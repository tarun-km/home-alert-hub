/**
 * Wire format.
 *
 * Alerts go to the household topic as normal ntfy messages, so any caregiver can receive them
 * with the free ntfy app, even without this app installed. The machine-readable part rides in
 * the message's click URL (homealerthub://alert?...), which also opens this app when tapped.
 *
 * Receipts (delivered, ack, pass, resolved, cancel) and heartbeats go to a separate control topic
 * as short pipe-separated strings, so the ESP32 firmware and the ntfy app's action buttons can
 * produce them with a static body.
 */
import type { AlertEvent, AlertKind, Control, Role, Urgency } from './types';

export const CLICK_PREFIX = 'homealerthub://alert';

const KINDS: AlertKind[] = ['call', 'need', 'sound', 'sensor', 'device-alarm', 'power', 'test'];
const URGENCIES: Urgency[] = ['urgent', 'normal', 'info'];
const ROLES: Role[] = ['call', 'sound', 'caregiver', 'night', 'relay'];

export function encodeAlertClick(e: AlertEvent): string {
  const p = new URLSearchParams();
  p.set('i', e.id);
  p.set('k', e.kind);
  p.set('c', e.code);
  p.set('u', e.urgency);
  p.set('d', e.deviceId);
  p.set('f', e.from);
  p.set('t', String(e.at));
  p.set('s', String(e.step));
  if (e.test) p.set('x', '1');
  if (e.label) p.set('l', e.label);
  return `${CLICK_PREFIX}?${p.toString()}`;
}

/** Parses a click URL. Tolerates fields the ESP32 cannot fill (time, device id). */
export function decodeAlertClick(url: string | undefined, receivedAt: number): AlertEvent | null {
  if (!url || !url.startsWith(CLICK_PREFIX)) return null;
  const query = url.slice(CLICK_PREFIX.length).replace(/^\?/, '');
  const p = new URLSearchParams(query);
  const id = p.get('i');
  const code = p.get('c');
  if (!id || !code) return null;
  const kind = (p.get('k') ?? 'call') as AlertKind;
  const urgency = (p.get('u') ?? 'urgent') as Urgency;
  const at = Number(p.get('t'));
  return {
    id: clean(id, 40),
    kind: KINDS.includes(kind) ? kind : 'call',
    code: clean(code, 40),
    urgency: URGENCIES.includes(urgency) ? urgency : 'urgent',
    deviceId: clean(p.get('d') ?? 'node', 40),
    from: clean(p.get('f') ?? 'Device', 60),
    // A node without a clock sends t=0: fall back to when we received it.
    at: Number.isFinite(at) && at > 1_500_000_000_000 ? at : receivedAt,
    step: Math.max(0, Number(p.get('s')) || 0),
    test: p.get('x') === '1',
    label: p.get('l') ? clean(p.get('l')!, 60) : undefined,
  };
}

function clean(value: string, max: number): string {
  return value.replace(/[\u0000-\u001f|]/g, ' ').trim().slice(0, max);
}

export function encodeControl(c: Control): string {
  if (c.type === 'hb') {
    return ['hb', c.deviceId, c.from, c.role, c.at, c.battery ?? '', c.mains === undefined ? '' : c.mains ? 1 : 0]
      .map((v) => clean(String(v), 60))
      .join('|');
  }
  return [c.type, c.alertId, c.by, c.at].map((v) => clean(String(v), 60)).join('|');
}

/**
 * Parses a control message. The ntfy app's "On my way" button sends "ack|<id>|phone" without
 * a time, so a missing time becomes the time we received it.
 */
export function decodeControl(text: string, receivedAt: number): Control | null {
  const parts = text.trim().split('|');
  const type = parts[0];
  if (type === 'hb') {
    const [, deviceId, from, role, at, battery, mains] = parts;
    if (!deviceId || !ROLES.includes(role as Role)) return null;
    return {
      type: 'hb',
      deviceId,
      from: from || deviceId,
      role: role as Role,
      at: toTime(at, receivedAt),
      battery: battery ? Number(battery) : undefined,
      mains: mains === '' || mains === undefined ? undefined : mains === '1',
    };
  }
  if (type === 'delivered' || type === 'ack' || type === 'pass' || type === 'resolved' || type === 'cancel') {
    const [, alertId, by, at] = parts;
    if (!alertId) return null;
    return { type, alertId, by: by || 'someone', at: toTime(at, receivedAt) };
  }
  return null;
}

function toTime(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 1_500_000_000_000 ? n : fallback;
}

/** ntfy priority for an alert: 5 (max) breaks through Do Not Disturb when the caregiver allows it. */
export function priorityFor(urgency: Urgency, step: number): 1 | 2 | 3 | 4 | 5 {
  if (urgency === 'urgent') return 5;
  if (urgency === 'normal') return step > 0 ? 5 : 4;
  return 3;
}
