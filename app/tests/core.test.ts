import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { decodeAlertClick, decodeControl, encodeAlertClick, encodeControl, priorityFor } from '../src/core/protocol';
import { formatTopic, newHouseholdTopic, parseHouseholdCode, controlTopic } from '../src/core/ids';
import { Escalation, DEFAULT_LADDER, MAX_REPEATS } from '../src/core/escalation';
import { compareVariants, nextVariant, percentile, summariseAlerts, soundPrecision, type WakeTest } from '../src/core/metrics';
import { Dwell, PressFilter, Scanner } from '../src/core/scanning';
import { AlertHub, type HubPlatform } from '../src/core/hub';
import { LoopbackTransport, resetLoopback, type PublishOptions, type Transport } from '../src/core/transport';
import { defaultSettings } from '../src/core/store';
import { HEARTBEAT_DAILY_SHARE, NODE_HEARTBEAT_MIN, PUBLIC_DAILY_LIMIT, RESERVED_FOR_ALERTS, heartbeatMinutes, staleAfterMs } from '../src/core/budget';
import type { AlertEvent, AlertRecord, Settings } from '../src/core/types';

const event: AlertEvent = {
  id: 'abc123',
  kind: 'need',
  code: 'water',
  urgency: 'normal',
  deviceId: 'dev1',
  from: "Ravi's bed",
  at: 1_766_000_000_000,
  step: 1,
  test: false,
  label: 'Water please',
};

describe('protocol', () => {
  it('round-trips an alert through the click URL', () => {
    const url = encodeAlertClick(event);
    expect(url.startsWith('homealerthub://alert?')).toBe(true);
    expect(decodeAlertClick(url, 5)).toEqual(event);
  });

  it('accepts a minimal alert from the ESP32 node without a clock', () => {
    const e = decodeAlertClick('homealerthub://alert?i=n1&k=call&c=help&u=urgent&f=Bedside%20node&t=0', 42_000);
    expect(e).toMatchObject({ id: 'n1', code: 'help', urgency: 'urgent', from: 'Bedside node', at: 42_000, step: 0 });
  });

  it('rejects foreign click URLs', () => {
    expect(decodeAlertClick('https://example.com', 1)).toBeNull();
    expect(decodeAlertClick(undefined, 1)).toBeNull();
  });

  it('round-trips control messages and strips the separator from names', () => {
    const c = { type: 'ack' as const, alertId: 'abc', by: 'Anita|x', at: 1_766_000_000_001 };
    expect(decodeControl(encodeControl(c), 0)).toEqual({ ...c, by: 'Anita x' });
    const hb = { type: 'hb' as const, deviceId: 'd', from: 'Bed', role: 'call' as const, at: 1_766_000_000_002, battery: 80, mains: true };
    expect(decodeControl(encodeControl(hb), 0)).toEqual(hb);
  });

  it('parses the static ack body sent by the ntfy app button', () => {
    expect(decodeControl('ack|abc|phone', 777)).toEqual({ type: 'ack', alertId: 'abc', by: 'phone', at: 777 });
  });

  it('uses max priority for urgent alerts and escalations', () => {
    expect(priorityFor('urgent', 0)).toBe(5);
    expect(priorityFor('normal', 0)).toBe(4);
    expect(priorityFor('normal', 1)).toBe(5);
  });
});

describe('household codes', () => {
  it('creates 100-bit topics and parses them back from any format', () => {
    const t = newHouseholdTopic();
    expect(t).toMatch(/^hah-[a-z2-9]{20}$/);
    expect(parseHouseholdCode(formatTopic(t), 'https://ntfy.sh')).toEqual({ server: 'https://ntfy.sh', topic: t });
    expect(parseHouseholdCode(`https://ntfy.example.org/${t}`, 'https://ntfy.sh')).toEqual({ server: 'https://ntfy.example.org', topic: t });
    expect(parseHouseholdCode('hello', 'https://ntfy.sh')).toBeNull();
    expect(controlTopic(t)).toBe(t + '-ctl');
  });
});

describe('escalation ladder', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs each step on time and repeats the last step', () => {
    const steps: number[] = [];
    const e = new Escalation(DEFAULT_LADDER, (_i, _s, attempt) => steps.push(attempt));
    e.start();
    expect(steps).toEqual([0]);
    vi.advanceTimersByTime(45_000);
    expect(steps).toEqual([0, 1]);
    vi.advanceTimersByTime(75_000);
    expect(steps).toEqual([0, 1, 2]);
    vi.advanceTimersByTime(180_000 * MAX_REPEATS + 1);
    expect(steps.length).toBe(3 + MAX_REPEATS);
  });

  it('stops when acknowledged', () => {
    const steps: number[] = [];
    const e = new Escalation(DEFAULT_LADDER, (_i, _s, attempt) => steps.push(attempt));
    e.start();
    vi.advanceTimersByTime(10_000);
    e.stop();
    vi.advanceTimersByTime(3_600_000);
    expect(steps).toEqual([0]);
  });
});

describe('switch access', () => {
  it('debounces tremor double-presses', () => {
    const f = new PressFilter({ debounceMs: 400, holdMs: 0 });
    expect(f.down(0)).toBe(true);
    f.up(50);
    expect(f.down(200)).toBe(false);
    f.up(250);
    expect(f.down(500)).toBe(true);
  });

  it('ignores key repeat while a switch is held', () => {
    const f = new PressFilter({ debounceMs: 0, holdMs: 0 });
    expect(f.down(0)).toBe(true);
    expect(f.down(30)).toBe(false);
  });

  it('requires a hold when hold time is set, to filter spasms', () => {
    const f = new PressFilter({ debounceMs: 0, holdMs: 500 });
    expect(f.down(0)).toBe(false);
    expect(f.up(200)).toBe(false);
    f.down(1000);
    expect(f.holdProgress(1250)).toBeCloseTo(0.5);
    expect(f.up(1600)).toBe(true);
  });

  it('auto-scan parks on the call button after idle cycles', () => {
    const s = new Scanner(3, 2);
    const seen = Array.from({ length: 8 }, () => s.tick().index);
    expect(seen.slice(0, 6)).toEqual([1, 2, 0, 1, 2, 0]);
    expect(s.parked).toBe(true);
    expect(s.state.index).toBe(0);
    expect(s.pick()).toBe(0);
  });

  it('dwell selects after the dwell time and only once', () => {
    const d = new Dwell(1000);
    expect(d.over('call', 0)).toBeNull();
    expect(d.over('call', 500)).toBeNull();
    expect(d.progress(500)).toBeCloseTo(0.5);
    expect(d.over('call', 1000)).toBe('call');
    expect(d.over('call', 1500)).toBeNull();
    expect(d.over('water', 1600)).toBeNull();
  });
});

describe('metrics', () => {
  it('computes percentiles', () => {
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([], 50)).toBeNull();
    expect(percentile([10, 20], 95)).toBeCloseTo(19.5);
  });

  it('summarises delivery against the 10 second target', () => {
    const base = (id: string, delivered: number | undefined, ack?: number): AlertRecord => ({
      event: { ...event, id, test: id === 't' },
      mine: true,
      status: ack ? 'acked' : 'delivered',
      raisedAt: 0,
      serverAt: 300,
      deliveredAt: delivered,
      deliveredTo: [],
      ackAt: ack,
      steps: 1,
      channels: ['push'],
    });
    const s = summariseAlerts([base('a', 2000, 30_000), base('b', 4000), base('c', 15_000), base('t', 1000, 9000)], 86_400_000 * 2);
    expect(s.deliveredShareWithinTarget).toBe(0.75);
    expect(s.deliveryP50).toBe(3000);
    expect(s.tests).toBe(1);
    expect(s.daysSinceTest).toBeCloseTo(2);
  });

  it('compares alarm variants and keeps exploring both', () => {
    const tests: WakeTest[] = [];
    for (let i = 0; i < 5; i++) tests.push({ at: i, variant: 'A', ackMs: 20_000 }, { at: i, variant: 'B', ackMs: i < 2 ? 30_000 : null });
    const [a, b] = compareVariants(tests);
    expect(a.wakeShare).toBe(1);
    expect(b.wakeShare).toBe(0.4);
    const picks = Array.from({ length: 4 }, (_, i) => nextVariant([...tests, ...tests.slice(0, i)]));
    expect(picks.filter((p) => p === 'A').length).toBeGreaterThanOrEqual(3);
  });

  it('computes per-sound precision from false-alarm marks', () => {
    const p = soundPrecision([
      { at: 1, code: 'knock', label: 'Knock', score: 1 },
      { at: 2, code: 'knock', label: 'Knock', score: 1, falseAlarm: true },
    ]);
    expect(p[0].precision).toBe(0.5);
  });
});

describe('message budget on the public server', () => {
  const pub = 'https://ntfy.sh';

  it('never lets health signals use the messages a call for help needs', () => {
    for (let devices = 1; devices <= 12; devices++) {
      const perDay = (devices * 24 * 60) / heartbeatMinutes(pub, devices);
      expect(perDay).toBeLessThanOrEqual(HEARTBEAT_DAILY_SHARE);
      expect(PUBLIC_DAILY_LIMIT - perDay).toBeGreaterThan(RESERVED_FOR_ALERTS);
    }
    expect((24 * 60) / NODE_HEARTBEAT_MIN).toBeLessThan(HEARTBEAT_DAILY_SHARE);
  });

  it('checks more often on a self-hosted server, which has no daily limit', () => {
    expect(heartbeatMinutes('http://192.168.1.10:8080', 5)).toBe(5);
    expect(heartbeatMinutes('https://ntfy.sh/', 5)).toBeGreaterThan(30);
  });

  it('waits for more than two missed signals before calling a device offline', () => {
    for (const n of [1, 3, 6]) expect(staleAfterMs(pub, n)).toBeGreaterThan(2 * heartbeatMinutes(pub, n) * 60_000);
  });

  it('pauses health signals when the quota runs low, and still sends alerts', async () => {
    const sent: PublishOptions[] = [];
    const transport: Transport = {
      name: 'low',
      quota: async () => ({ limit: 250, remaining: RESERVED_FOR_ALERTS - 1 }),
      publish: async (o) => void sent.push(o),
      subscribe: () => () => {},
    };
    const s: Settings = { ...defaultSettings(), role: 'call', deviceName: 'Ravi', topic: 'hah-testtopic12345' };
    const hub = new AlertHub({
      transport,
      settings: () => s,
      platform: { siren: () => {}, sms: async () => false, battery: async () => ({}) },
      text: () => ({ title: 'Help', message: 'help', ackLabel: 'On my way', sms: 'Help' }),
    });
    await hub.sendHeartbeat();
    expect(sent).toHaveLength(0);
    hub.raise({ kind: 'call', code: 'help', urgency: 'urgent' });
    await new Promise((r) => setTimeout(r, 5));
    expect(sent).toHaveLength(1);
    hub.dispose();
  });
});

describe('AlertHub end to end over the loopback transport', () => {
  beforeEach(() => resetLoopback());

  const platform: HubPlatform = { siren: () => {}, sms: async () => false, battery: async () => ({}) };
  const text = (e: AlertEvent) => ({ title: 'Help', message: e.code, ackLabel: 'On my way', sms: 'Help' });

  function hubFor(role: Settings['role'], name: string, transport: Transport = new LoopbackTransport(5)) {
    const s: Settings = { ...defaultSettings(), role, deviceName: name, topic: 'hah-testtopic12345', setupDone: true };
    return new AlertHub({ transport, settings: () => s, platform, text });
  }

  it('delivers, acknowledges and tells the person help is coming', async () => {
    const person = hubFor('call', 'Ravi');
    const carer = hubFor('caregiver', 'Anita');
    person.start();
    carer.start();
    const incoming = new Promise<AlertRecord>((res) => carer.on((e) => e.type === 'incoming' && res(e.record)));
    const acked = new Promise<AlertRecord>((res) => person.on((e) => e.type === 'acked' && res(e.record)));

    const r = person.raise({ kind: 'call', code: 'help', urgency: 'urgent' });
    const got = await incoming;
    expect(got.event.code).toBe('help');
    expect(got.event.from).toBe('Ravi');
    await new Promise((res) => setTimeout(res, 50));
    expect(person.records.get(r.event.id)?.deliveredTo).toContain('Anita');

    carer.acknowledge(got.event.id);
    const done = await acked;
    expect(done.status).toBe('acked');
    expect(done.ackBy).toBe('Anita');
    person.dispose();
    carer.dispose();
  });

  it('calls the next step at once when a caregiver cannot go', async () => {
    const person = hubFor('call', 'Ravi');
    const carer = hubFor('caregiver', 'Anita');
    person.start();
    carer.start();
    const incoming = new Promise<AlertRecord>((res) => carer.on((e) => e.type === 'incoming' && res(e.record)));
    const r = person.raise({ kind: 'call', code: 'help', urgency: 'urgent' });
    await incoming;
    expect(person.records.get(r.event.id)?.steps).toBe(1);
    carer.pass(r.event.id);
    await new Promise((res) => setTimeout(res, 60));
    const mine = person.records.get(r.event.id)!;
    expect(mine.passedBy).toEqual(['Anita']);
    expect(mine.steps).toBe(2);
    expect(mine.status).not.toBe('acked');
    person.dispose();
    carer.dispose();
  });

  it('marks a cancelled alert as a false alarm on both sides', async () => {
    const person = hubFor('call', 'Ravi');
    const carer = hubFor('caregiver', 'Anita');
    person.start();
    carer.start();
    const incoming = new Promise<AlertRecord>((res) => carer.on((e) => e.type === 'incoming' && res(e.record)));
    const r = person.raise({ kind: 'call', code: 'help', urgency: 'urgent' });
    await incoming;
    person.cancel(r.event.id);
    await new Promise((res) => setTimeout(res, 50));
    expect(carer.records.get(r.event.id)?.status).toBe('cancelled');
    expect(person.records.get(r.event.id)?.falseAlarm).toBe(true);
    person.dispose();
    carer.dispose();
  });

  it('falls back to SMS and the siren when push fails', async () => {
    const failing: Transport = {
      name: 'down',
      publish: (_o: PublishOptions) => Promise.reject(new Error('offline')),
      subscribe: () => () => {},
    };
    const sms = vi.fn(async () => true);
    const siren = vi.fn();
    const s: Settings = { ...defaultSettings(), role: 'call', deviceName: 'Ravi', topic: 'hah-testtopic12345', smsNumbers: ['+919999999999'] };
    const hub = new AlertHub({ transport: failing, settings: () => s, platform: { siren, sms, battery: async () => ({}) }, text });
    const r = hub.raise({ kind: 'call', code: 'help', urgency: 'urgent' });
    await new Promise((res) => setTimeout(res, 20));
    expect(sms).toHaveBeenCalledOnce();
    expect(siren).toHaveBeenCalledWith(true);
    expect(hub.records.get(r.event.id)?.channels).toContain('sms');
    hub.dispose();
  });
});
