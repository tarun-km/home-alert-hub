/**
 * Metrics that matter for a safety product, measured on the device itself.
 *
 * Product targets come from the README:
 * - Alert delivery within 10 seconds in 95 percent of tests.
 * - Caregivers wake in 9 of 10 night tests.
 * Design metrics measure how much effort the interface costs the person using it.
 */
import type { AlarmVariant, AlertRecord, DeviceSeen } from './types';

export const TARGETS = {
  deliveryWithinSec: 10,
  deliveryShare: 0.95,
  wakeShare: 0.9,
  ackWithinSec: 120,
  selfTestEveryDays: 7,
};

export interface WakeTest {
  at: number;
  variant: AlarmVariant;
  ackMs: number | null;
}

export interface SoundEvent {
  at: number;
  code: string;
  label: string;
  score: number;
  falseAlarm?: boolean;
}

export function percentile(values: number[], p: number): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const rank = (p / 100) * (v.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return v[lo] + (v[hi] - v[lo]) * (rank - lo);
}

export interface AlertSummary {
  total: number;
  tests: number;
  real: number;
  deliveredShareWithinTarget: number | null;
  deliveryP50: number | null;
  deliveryP95: number | null;
  serverP50: number | null;
  ackP50: number | null;
  ackShareWithinTarget: number | null;
  escalatedShare: number | null;
  falseAlarmShare: number | null;
  failed: number;
  inputP50: number | null;
  lastTestAt: number | null;
  daysSinceTest: number | null;
}

/** Summarise alerts this device raised. Latencies in ms. */
export function summariseAlerts(records: AlertRecord[], now = Date.now()): AlertSummary {
  const mine = records.filter((r) => r.mine);
  const delivered = mine.filter((r) => r.deliveredAt).map((r) => r.deliveredAt! - r.raisedAt);
  const server = mine.filter((r) => r.serverAt).map((r) => r.serverAt! - r.raisedAt);
  const acked = mine.filter((r) => r.ackAt).map((r) => r.ackAt! - r.raisedAt);
  const settled = mine.filter((r) => r.status !== 'sending' && r.status !== 'cancelled');
  const withinTarget = settled.filter((r) => r.deliveredAt && r.deliveredAt - r.raisedAt <= TARGETS.deliveryWithinSec * 1000);
  const tests = mine.filter((r) => r.event.test);
  const lastTestAt = tests.length ? Math.max(...tests.map((r) => r.raisedAt)) : null;
  const real = mine.filter((r) => !r.event.test);
  const ackWithin = mine.filter((r) => r.ackAt && r.ackAt - r.raisedAt <= TARGETS.ackWithinSec * 1000);
  return {
    total: mine.length,
    tests: tests.length,
    real: real.length,
    deliveredShareWithinTarget: settled.length ? withinTarget.length / settled.length : null,
    deliveryP50: percentile(delivered, 50),
    deliveryP95: percentile(delivered, 95),
    serverP50: percentile(server, 50),
    ackP50: percentile(acked, 50),
    ackShareWithinTarget: settled.length ? ackWithin.length / settled.length : null,
    escalatedShare: settled.length ? settled.filter((r) => r.steps > 1).length / settled.length : null,
    falseAlarmShare: real.length ? real.filter((r) => r.falseAlarm || r.status === 'cancelled').length / real.length : null,
    failed: mine.filter((r) => r.status === 'failed').length,
    inputP50: percentile(mine.filter((r) => r.inputMs !== undefined).map((r) => r.inputMs!), 50),
    lastTestAt,
    daysSinceTest: lastTestAt !== null ? (now - lastTestAt) / 86_400_000 : null,
  };
}

export interface VariantResult {
  variant: AlarmVariant;
  n: number;
  woke: number;
  wakeShare: number | null;
  ackP50: number | null;
}

/** A/B comparison of caregiver alarm patterns, measured by night wake tests. */
export function compareVariants(tests: WakeTest[], wokeWithinMs = 60_000): VariantResult[] {
  return (['A', 'B'] as AlarmVariant[]).map((variant) => {
    const t = tests.filter((x) => x.variant === variant);
    const woke = t.filter((x) => x.ackMs !== null && x.ackMs <= wokeWithinMs);
    return {
      variant,
      n: t.length,
      woke: woke.length,
      wakeShare: t.length ? woke.length / t.length : null,
      ackP50: percentile(t.filter((x) => x.ackMs !== null).map((x) => x.ackMs!), 50),
    };
  });
}

/**
 * Picks the alarm variant for the next wake test: alternate until each has 5 runs,
 * then keep testing the better one but still give the other one in four tests.
 */
export function nextVariant(tests: WakeTest[]): AlarmVariant {
  const [a, b] = compareVariants(tests);
  if (a.n < 5 || b.n < 5) return a.n <= b.n ? 'A' : 'B';
  const better: AlarmVariant = (a.wakeShare ?? 0) >= (b.wakeShare ?? 0) ? 'A' : 'B';
  const other: AlarmVariant = better === 'A' ? 'B' : 'A';
  return tests.length % 4 === 3 ? other : better;
}

export interface SoundPrecision {
  code: string;
  label: string;
  detections: number;
  falseAlarms: number;
  precision: number | null;
}

/** Per-sound precision from the person's own "that was wrong" marks. */
export function soundPrecision(events: SoundEvent[]): SoundPrecision[] {
  const by = new Map<string, SoundPrecision>();
  for (const e of events) {
    const row = by.get(e.code) ?? { code: e.code, label: e.label, detections: 0, falseAlarms: 0, precision: null };
    row.detections++;
    if (e.falseAlarm) row.falseAlarms++;
    by.set(e.code, row);
  }
  return [...by.values()]
    .map((r) => ({ ...r, precision: r.detections ? (r.detections - r.falseAlarms) / r.detections : null }))
    .sort((x, y) => y.detections - x.detections);
}

export function staleDevices(devices: DeviceSeen[], staleMs: number, now = Date.now()): DeviceSeen[] {
  return devices.filter((d) => now - d.lastSeen > staleMs);
}

/** Median time this caregiver took to answer, measured on their own clock only. */
export function answerTime(records: AlertRecord[]): number | null {
  return percentile(
    records.filter((r) => !r.mine && r.ackAt && r.deliveredAt).map((r) => Math.max(0, r.ackAt! - r.deliveredAt!)),
    50,
  );
}

export function toCsv(records: AlertRecord[]): string {
  const head = 'id,kind,code,urgency,test,status,raised,server_ms,delivered_ms,ack_ms,ack_by,steps,channels,input_ms';
  const rows = records.map((r) =>
    [
      r.event.id,
      r.event.kind,
      r.event.code,
      r.event.urgency,
      r.event.test ? 1 : 0,
      r.status,
      new Date(r.raisedAt).toISOString(),
      r.serverAt ? r.serverAt - r.raisedAt : '',
      r.deliveredAt ? r.deliveredAt - r.raisedAt : '',
      r.ackAt ? r.ackAt - r.raisedAt : '',
      r.ackBy ?? '',
      r.steps,
      r.channels.join(' '),
      r.inputMs ?? '',
    ].join(','),
  );
  return [head, ...rows].join('\n');
}
