/**
 * AlertHub: raises alerts with escalation, tracks delivery and acknowledgement, and keeps
 * a heartbeat so a silent failure (dead battery, lost Wi-Fi) is noticed by caregivers.
 * It has no UI code: screens subscribe to its events.
 */
import { Escalation, realTimers, type Timers } from './escalation';
import { controlTopic, newAlertId } from './ids';
import { decodeAlertClick, decodeControl, encodeAlertClick, encodeControl, priorityFor } from './protocol';
import { RESERVED_FOR_ALERTS, heartbeatMinutes, staleAfterMs } from './budget';
import type { IncomingMessage, LinkState, NtfyAction, Quota, Transport } from './transport';
import type { AlertEvent, AlertKind, AlertRecord, Control, DeviceSeen, Settings, Urgency } from './types';

export interface HubPlatform {
  /** Start or stop a loud local siren on this device (escalation step). */
  siren(on: boolean): void;
  /** Send SMS to backup numbers. Resolves false where SMS is not available. */
  sms(numbers: string[], text: string): Promise<boolean>;
  battery(): Promise<{ level?: number; charging?: boolean }>;
}

export interface AlertText {
  title: string;
  message: string;
  ackLabel: string;
  sms: string;
}

export type HubEvent =
  | { type: 'changed' }
  | { type: 'incoming'; record: AlertRecord }
  | { type: 'acked'; record: AlertRecord }
  | { type: 'link'; state: LinkState };

export interface RaiseOptions {
  kind: AlertKind;
  code: string;
  urgency: Urgency;
  test?: boolean;
  label?: string;
  inputMs?: number;
}

export interface HubDeps {
  transport: Transport;
  settings: () => Settings;
  platform: HubPlatform;
  text: (e: AlertEvent) => AlertText;
  timers?: Timers;
  now?: () => number;
  initialRecords?: AlertRecord[];
  initialDevices?: DeviceSeen[];
  onPersist?: (records: AlertRecord[], devices: DeviceSeen[]) => void;
}

const REPLAY_SETTLE_MS = 2000;
const TAKEOVER_MAX_AGE_MS = 10 * 60_000;
const RETRY_MS = [3000, 8000, 15000, 30000];

export class AlertHub {
  readonly records = new Map<string, AlertRecord>();
  readonly devices = new Map<string, DeviceSeen>();
  link: LinkState = 'connecting';
  quota: Quota | null = null;

  private listeners = new Set<(e: HubEvent) => void>();
  private escalations = new Map<string, Escalation>();
  private unsubscribe: (() => void) | null = null;
  private heartbeatHandle: ReturnType<typeof setTimeout> | null = null;
  private subscribedAt = 0;
  private pendingReplay: AlertRecord[] = [];
  private sirenOwners = new Set<string>();
  private readonly timers: Timers;
  private readonly now: () => number;

  constructor(private readonly deps: HubDeps) {
    this.timers = deps.timers ?? realTimers;
    this.now = deps.now ?? (() => Date.now());
    deps.initialRecords?.forEach((r) => this.records.set(r.event.id, r));
    deps.initialDevices?.forEach((d) => this.devices.set(d.deviceId, d));
  }

  on(fn: (e: HubEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: HubEvent) {
    this.listeners.forEach((fn) => fn(e));
    if (e.type === 'changed' || e.type === 'incoming' || e.type === 'acked') this.persist();
  }

  private persist() {
    this.deps.onPersist?.([...this.records.values()], [...this.devices.values()]);
  }

  private get s(): Settings {
    return this.deps.settings();
  }

  start(): void {
    this.stop();
    const s = this.s;
    if (!s.topic) return;
    this.subscribedAt = this.now();
    this.unsubscribe = this.deps.transport.subscribe(
      [s.topic, controlTopic(s.topic)],
      (m) => this.onMessage(m),
      (state) => {
        this.link = state;
        this.emit({ type: 'link', state });
      },
    );
    this.timers.setTimeout(() => this.settleReplay(), REPLAY_SETTLE_MS);
    this.scheduleHeartbeat(0);
  }

  /** Devices in this home, including this one. */
  get homeSize(): number {
    return this.devices.size + 1;
  }

  get staleMs(): number {
    return staleAfterMs(this.s.server, this.homeSize);
  }

  private scheduleHeartbeat(delayMs: number) {
    this.heartbeatHandle = setTimeout(() => {
      void this.sendHeartbeat();
      this.scheduleHeartbeat(heartbeatMinutes(this.s.server, this.homeSize) * 60_000);
    }, delayMs);
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.heartbeatHandle) clearTimeout(this.heartbeatHandle);
    this.heartbeatHandle = null;
  }

  dispose(): void {
    this.stop();
    this.escalations.forEach((e) => e.stop());
    this.escalations.clear();
    this.deps.platform.siren(false);
  }

  list(): AlertRecord[] {
    return [...this.records.values()].sort((a, b) => b.raisedAt - a.raisedAt);
  }

  /** Alerts that still need someone. */
  open(): AlertRecord[] {
    return this.list().filter((r) => r.status === 'sending' || r.status === 'sent' || r.status === 'delivered');
  }

  // ---------- raising ----------

  raise(o: RaiseOptions): AlertRecord {
    const s = this.s;
    const event: AlertEvent = {
      id: newAlertId(),
      kind: o.kind,
      code: o.code,
      urgency: o.urgency,
      deviceId: s.deviceId,
      from: s.deviceName || 'Home Alert Hub',
      at: this.now(),
      step: 0,
      test: !!o.test,
      label: o.label,
    };
    const record: AlertRecord = {
      event,
      mine: true,
      status: 'sending',
      raisedAt: event.at,
      deliveredTo: [],
      steps: 0,
      channels: [],
      inputMs: o.inputMs,
    };
    this.records.set(event.id, record);
    this.emit({ type: 'changed' });

    // Info-level events (an appliance beep relayed for awareness) never escalate.
    const ladder = o.urgency === 'info' ? [{ afterSec: 0, push: true, siren: false, sms: false }] : s.ladder;
    const esc = new Escalation(ladder, (index, step, attempt) => void this.runStep(record, index, step, attempt), this.timers);
    this.escalations.set(event.id, esc);
    esc.start();
    return record;
  }

  private async runStep(
    record: AlertRecord,
    _index: number,
    step: { push: boolean; siren: boolean; sms: boolean },
    attempt: number,
  ): Promise<void> {
    record.steps = attempt + 1;
    record.event = { ...record.event, step: attempt };
    if (step.siren && !record.event.test) this.setSiren(record.event.id, true);
    const tasks: Promise<unknown>[] = [];
    if (step.push) tasks.push(this.pushWithRetry(record, attempt));
    if (step.sms) tasks.push(this.sendSms(record));
    await Promise.all(tasks);
    this.emit({ type: 'changed' });
  }

  private publishAlert(record: AlertRecord): Promise<void> {
    const s = this.s;
    const text = this.deps.text(record.event);
    const ack: NtfyAction = {
      action: 'http',
      label: text.ackLabel,
      url: `${s.server.replace(/\/+$/, '')}/${controlTopic(s.topic)}`,
      method: 'POST',
      body: `ack|${record.event.id}|phone`,
      clear: true,
    };
    return this.deps.transport.publish({
      topic: s.topic,
      title: text.title,
      message: text.message,
      priority: priorityFor(record.event.urgency, record.event.step),
      tags: [record.event.test ? 'white_check_mark' : record.event.urgency === 'urgent' ? 'rotating_light' : 'bell'],
      click: encodeAlertClick(record.event),
      actions: record.event.urgency === 'info' ? undefined : [ack],
    });
  }

  private async pushWithRetry(record: AlertRecord, attempt: number): Promise<void> {
    for (let tryNo = 0; tryNo <= RETRY_MS.length; tryNo++) {
      if (this.isClosed(record)) return;
      try {
        await this.publishAlert(record);
        record.serverAt ??= this.now();
        if (!record.channels.includes('push')) record.channels.push('push');
        if (record.status === 'sending') record.status = 'sent';
        record.error = undefined;
        this.emit({ type: 'changed' });
        return;
      } catch (err) {
        record.error = err instanceof Error ? err.message : String(err);
        this.emit({ type: 'changed' });
        // First push failed: do not wait for the ladder, try SMS and the local siren now.
        if (attempt === 0 && tryNo === 0 && !record.event.test) {
          this.setSiren(record.event.id, true);
          void this.sendSms(record);
        }
        if (tryNo < RETRY_MS.length) await new Promise((r) => this.timers.setTimeout(() => r(null), RETRY_MS[tryNo]));
      }
    }
    if (record.status === 'sending') record.status = 'failed';
    this.emit({ type: 'changed' });
  }

  private async sendSms(record: AlertRecord): Promise<void> {
    const numbers = this.s.smsNumbers.filter(Boolean);
    if (!numbers.length || record.channels.includes('sms') || this.isClosed(record)) return;
    const ok = await this.deps.platform.sms(numbers, this.deps.text(record.event).sms).catch(() => false);
    if (ok) {
      record.channels.push('sms');
      if (record.status === 'sending' || record.status === 'failed') record.status = 'sent';
      this.emit({ type: 'changed' });
    }
  }

  private setSiren(alertId: string, on: boolean) {
    if (on) this.sirenOwners.add(alertId);
    else this.sirenOwners.delete(alertId);
    this.deps.platform.siren(this.sirenOwners.size > 0);
    const r = this.records.get(alertId);
    if (on && r && !r.channels.includes('siren')) r.channels.push('siren');
  }

  private isClosed(r: AlertRecord): boolean {
    return r.status === 'acked' || r.status === 'resolved' || r.status === 'cancelled';
  }

  private finish(record: AlertRecord, status: 'acked' | 'resolved' | 'cancelled') {
    this.escalations.get(record.event.id)?.stop();
    this.escalations.delete(record.event.id);
    this.setSiren(record.event.id, false);
    if (status === 'acked') {
      if (record.status === 'acked' || record.status === 'resolved') return;
      record.status = 'acked';
    } else {
      record.status = status;
      record.closedAt ??= this.now();
    }
  }

  /** The person presses again while waiting: send the next, louder call now instead of waiting. */
  repeat(alertId: string): void {
    const r = this.records.get(alertId);
    if (!r || !r.mine || this.isClosed(r)) return;
    const ladder = this.s.ladder;
    const next = ladder[Math.min(r.steps, ladder.length - 1)] ?? { afterSec: 0, push: true, siren: false, sms: false };
    void this.runStep(r, r.steps, { ...next, push: true }, r.steps);
  }

  /** The person (or caregiver) says it was a mistake. Counts towards the false-alarm metric. */
  cancel(alertId: string): void {
    const r = this.records.get(alertId);
    if (!r) return;
    this.finish(r, 'cancelled');
    r.falseAlarm = true;
    void this.sendControl({ type: 'cancel', alertId, by: this.s.deviceName || 'device', at: this.now() });
    this.emit({ type: 'changed' });
  }

  resolve(alertId: string): void {
    const r = this.records.get(alertId);
    if (!r) return;
    this.finish(r, 'resolved');
    void this.sendControl({ type: 'resolved', alertId, by: this.s.deviceName || 'device', at: this.now() });
    this.emit({ type: 'changed' });
  }

  /** Caregiver: "On my way". */
  acknowledge(alertId: string): void {
    const r = this.records.get(alertId);
    if (!r) return;
    r.ackAt ??= this.now();
    r.ackBy ??= this.s.deviceName || 'Caregiver';
    this.finish(r, 'acked');
    void this.sendControl({ type: 'ack', alertId, by: this.s.deviceName || 'Caregiver', at: this.now() });
    this.emit({ type: 'changed' });
  }

  /** Caregiver: "I can't go". The person's device calls the next step at once. */
  pass(alertId: string): void {
    const r = this.records.get(alertId);
    if (!r) return;
    const me = this.s.deviceName || 'Caregiver';
    r.passedBy = [...(r.passedBy ?? []), me];
    void this.sendControl({ type: 'pass', alertId, by: me, at: this.now() });
    this.emit({ type: 'changed' });
  }

  markFalseAlarm(alertId: string, value = true): void {
    const r = this.records.get(alertId);
    if (!r) return;
    r.falseAlarm = value;
    this.emit({ type: 'changed' });
  }

  private async sendControl(c: Control): Promise<void> {
    const s = this.s;
    if (!s.topic) return;
    try {
      await this.deps.transport.publish({ topic: controlTopic(s.topic), message: encodeControl(c), priority: 1 });
    } catch {
      /* receipts are best effort; the alert itself has its own retries */
    }
  }

  async sendHeartbeat(): Promise<void> {
    const s = this.s;
    this.quota = (await this.deps.transport.quota?.()) ?? null;
    this.emit({ type: 'changed' });
    // Keep the last messages of the day for real calls.
    if (this.quota && this.quota.remaining < RESERVED_FOR_ALERTS) return;
    const b = await this.deps.platform.battery().catch(() => ({}) as { level?: number; charging?: boolean });
    await this.sendControl({
      type: 'hb',
      deviceId: s.deviceId,
      from: s.deviceName || s.role,
      role: s.role,
      at: this.now(),
      battery: b.level !== undefined ? Math.round(b.level * 100) : undefined,
      mains: b.charging,
    });
  }

  // ---------- receiving ----------

  private onMessage(m: IncomingMessage) {
    const s = this.s;
    if (m.topic === controlTopic(s.topic)) {
      const c = decodeControl(m.message, m.time);
      if (c) this.onControl(c);
      return;
    }
    const event = decodeAlertClick(m.click, m.time);
    if (!event || event.deviceId === s.deviceId) return;
    const watching = s.role === 'caregiver' || s.role === 'night';
    if (!watching) return;

    const existing = this.records.get(event.id);
    if (existing) {
      // A repeat from the escalation ladder: keep our state, note the new step.
      existing.event = { ...existing.event, step: Math.max(existing.event.step, event.step) };
      existing.steps = Math.max(existing.steps, event.step + 1);
      if (!this.isClosed(existing) && this.isLive(m)) this.emit({ type: 'incoming', record: existing });
      else this.emit({ type: 'changed' });
      return;
    }
    const record: AlertRecord = {
      event,
      mine: false,
      status: 'delivered',
      raisedAt: event.at,
      deliveredAt: this.now(),
      deliveredTo: [s.deviceName || 'me'],
      steps: event.step + 1,
      channels: ['push'],
    };
    this.records.set(event.id, record);
    if (s.role === 'caregiver') {
      void this.sendControl({ type: 'delivered', alertId: event.id, by: s.deviceName || 'Caregiver', at: this.now() });
    }
    if (this.isLive(m)) this.emit({ type: 'incoming', record });
    else {
      this.pendingReplay.push(record);
      this.emit({ type: 'changed' });
    }
  }

  /** Messages that arrived after we connected are live; older ones are replay from the server. */
  private isLive(m: IncomingMessage): boolean {
    return m.time >= this.subscribedAt - REPLAY_SETTLE_MS;
  }

  private settleReplay() {
    const now = this.now();
    for (const r of this.pendingReplay) {
      if (!this.isClosed(r) && now - r.raisedAt < TAKEOVER_MAX_AGE_MS) this.emit({ type: 'incoming', record: r });
    }
    this.pendingReplay = [];
  }

  private onControl(c: Control) {
    if (c.type === 'hb') {
      if (c.deviceId === this.s.deviceId) return;
      this.devices.set(c.deviceId, {
        deviceId: c.deviceId,
        from: c.from,
        role: c.role,
        lastSeen: c.at,
        battery: c.battery,
        mains: c.mains,
      });
      this.emit({ type: 'changed' });
      return;
    }
    const r = this.records.get(c.alertId);
    if (!r) return;
    switch (c.type) {
      case 'delivered':
        if (!r.deliveredTo.includes(c.by)) r.deliveredTo.push(c.by);
        r.deliveredAt ??= this.now();
        if (r.status === 'sent' || r.status === 'sending') r.status = 'delivered';
        break;
      case 'ack': {
        r.ackAt ??= this.now();
        r.ackBy ??= c.by;
        const wasOpen = !this.isClosed(r);
        this.finish(r, 'acked');
        if (wasOpen) this.emit({ type: 'acked', record: r });
        break;
      }
      case 'pass':
        if (!r.passedBy?.includes(c.by)) r.passedBy = [...(r.passedBy ?? []), c.by];
        if (r.mine) this.repeat(r.event.id);
        break;
      case 'resolved':
        this.finish(r, 'resolved');
        break;
      case 'cancel':
        this.finish(r, 'cancelled');
        r.falseAlarm = true;
        break;
    }
    this.emit({ type: 'changed' });
  }

  /** Connected caregivers seen recently, for "who will get my call" on the person's screen. */
  caregiversOnline(): DeviceSeen[] {
    const now = this.now();
    const staleMs = this.staleMs;
    return [...this.devices.values()].filter((d) => d.role === 'caregiver' && now - d.lastSeen < staleMs);
  }
}
