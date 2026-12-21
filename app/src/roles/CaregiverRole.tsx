/**
 * Caregiver. Design rules:
 * - Wake a tired person: loud alarm that keeps going until "On my way", vibration, screen on.
 * - One big answer button; the person in bed is told who is coming.
 * - Show silent failures: a call button or phone that stopped sending its health signal.
 * - Measure what matters: delivery time, answer time, and night wake tests comparing two alarms.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app-context';
import { compareVariants, nextVariant, staleDevices, summariseAlerts } from '../core/metrics';
import type { AlarmVariant, AlertRecord, Role } from '../core/types';
import { ago, labelFor, t } from '../i18n';
import { askNotificationPermission, keepAwake, notify, rearmWakeLockOnVisible, speak, stopVibration, vibrate } from '../platform/device';
import { audioUnlocked, startAlarm, stopAlarm, unlockAudio } from '../platform/sound';
import { Icon, type IconName } from '../ui/icons';
import { IconButton, LinkStatus, Stat, StepStrip, TopBar, clockText, formatMs, formatPct, useTick } from '../ui/kit';

const ROLE_ICON: Record<Role, IconName> = { call: 'bell', sound: 'ear', caregiver: 'heart', night: 'moon', relay: 'radio' };

export function CaregiverRole() {
  const { settings, hub, link, demo, go, peers, wakeTests, addWakeTest, shot, version } = useApp();
  const now = useTick(1000);
  const [armed, setArmed] = useState(audioUnlocked());
  const [alarmFor, setAlarmFor] = useState<AlertRecord | null>(null);
  const [wakeAt, setWakeAt] = useState('03:00');
  const [wakePlanned, setWakePlanned] = useState<number | null>(null);
  const wakeRun = useRef<{ variant: AlarmVariant; start: number } | null>(null);

  const variantFor = (): AlarmVariant => (settings.alarm.variant === 'ab' ? nextVariant(wakeTests) : settings.alarm.variant);

  const ring = (record: AlertRecord) => {
    const variant = record.alarmVariant ?? variantFor();
    record.alarmVariant = variant;
    setAlarmFor(record);
    startAlarm(variant, settings.alarm.volume, (cycle) => {
      // Variant B speaks the alert between pulses.
      if (variant === 'B' && cycle % 2 === 1 && settings.a11y.speech) {
        void speak(`${record.event.from}: ${labelFor(record.event)}`, settings.language);
      }
    });
    if (settings.a11y.haptics) vibrate([900, 300, 900, 300, 900, 300, 900]);
    void notify(t('care.needs', { from: record.event.from }), labelFor(record.event));
  };

  // Ring on every incoming alert; stop when anyone answers it.
  useEffect(() => {
    if (!hub) return;
    return hub.on((e) => {
      if (e.type === 'incoming' && e.record.event.urgency !== 'info') ring(e.record);
    });
  }, [hub]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (alarmFor && alarmFor.status !== 'delivered' && alarmFor.status !== 'sent' && alarmFor.status !== 'sending') {
      stopAlarm();
      stopVibration();
      if (wakeRun.current) finishWake(alarmFor.ackAt ?? Date.now());
      setAlarmFor(null);
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the device awake while on duty, so the alarm can ring.
  useEffect(() => {
    void keepAwake(true);
    const off = rearmWakeLockOnVisible(() => true);
    return () => {
      off();
      void keepAwake(false);
    };
  }, []);

  // Night wake test: ring at the chosen time, measure time to "On my way".
  useEffect(() => {
    if (!wakePlanned || now < wakePlanned) return;
    setWakePlanned(null);
    startWakeTest();
  }, [now, wakePlanned]); // eslint-disable-line react-hooks/exhaustive-deps

  const startWakeTest = () => {
    const variant = variantFor();
    wakeRun.current = { variant, start: Date.now() };
    const fake: AlertRecord = {
      event: { id: 'wake-' + Date.now(), kind: 'test', code: 'wake-test', urgency: 'urgent', deviceId: 'self', from: t('care.wakeTest'), at: Date.now(), step: 0, test: true },
      mine: false,
      status: 'delivered',
      raisedAt: Date.now(),
      deliveredTo: [],
      steps: 1,
      channels: ['siren'],
      alarmVariant: variant,
    };
    ring(fake);
  };

  const finishWake = (at: number) => {
    const run = wakeRun.current;
    if (!run) return;
    addWakeTest({ at: run.start, variant: run.variant, ackMs: at - run.start });
    wakeRun.current = null;
  };

  const answer = (r: AlertRecord) => {
    stopAlarm();
    stopVibration();
    if (r.event.kind === 'test' && r.event.code === 'wake-test') {
      finishWake(Date.now());
      setAlarmFor(null);
      return;
    }
    hub?.acknowledge(r.event.id);
    setAlarmFor(null);
  };

  const arm = async () => {
    setArmed(await unlockAudio());
    void askNotificationPermission();
  };

  // Screenshot states.
  useEffect(() => {
    if (shot === 'alert' && peers) {
      const h = setTimeout(() => peers.raise('help', 'call'), 800);
      return () => clearTimeout(h);
    }
  }, [shot, peers]);

  const list = hub?.list() ?? [];
  const open = list.filter((r) => !r.mine && (r.status === 'delivered' || r.status === 'sent'));
  const devices = useMemo(() => [...(hub?.devices.values() ?? [])].sort((a, b) => b.lastSeen - a.lastSeen), [hub, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const stale = staleDevices(devices, now);
  const received = list.filter((r) => !r.mine);
  const summary = summariseAlerts(received.map((r) => ({ ...r, mine: true })), now);
  const variants = compareVariants(wakeTests);

  return (
    <main className="shell wide" aria-label={t('role.caregiver.short')}>
      <TopBar
        eyebrow={t('care.eyebrow')}
        right={
          <>
            <IconButton icon="chart" label={t('common.metrics')} onClick={() => go('metrics')} />
            <IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />
          </>
        }
      />
      <div className="row spread wrap">
        <LinkStatus state={link} demo={demo} />
        {armed ? (
          <span className="status">
            <span className="dot ok" />
            {t('care.armed')}
          </span>
        ) : (
          <button className="btn primary" onClick={() => void arm()}>
            <Icon name="bell" /> {t('care.arm')}
          </button>
        )}
      </div>

      <div className="cols">
        <div className="stack" style={{ gap: 18 }}>
          {open.length === 0 ? (
            <section className="card xl stack" style={{ gap: 10, minHeight: 220, justifyContent: 'space-between' }}>
              <span className="eyebrow">{t('care.eyebrow')}</span>
              <div>
                <h1 className="display">{t('care.allCalm')}</h1>
                <p className="label" style={{ marginTop: 8 }}>
                  {t('care.allCalmSub')}
                </p>
              </div>
              {demo && peers && (
                <div className="row wrap">
                  <button className="chip" onClick={() => peers.raise('help', 'call')}>
                    {t('need.help')}
                  </button>
                  <button className="chip" onClick={() => peers.raise('water', 'need')}>
                    {t('need.water')}
                  </button>
                  <button className="chip" onClick={() => peers.raise('device-alarm', 'device-alarm')}>
                    {t('device-alarm')}
                  </button>
                </div>
              )}
            </section>
          ) : (
            open.map((r) => <OpenAlert key={r.event.id} record={r} now={now} onAnswer={() => answer(r)} />)
          )}

          <section className="card stack" aria-label={t('care.devices')}>
            <div className="card-row">
              <span className="eyebrow">{t('care.devices')}</span>
              {stale.length > 0 && <span className="badge orange">{stale.length}</span>}
            </div>
            {devices.length === 0 ? (
              <p className="label">{t('care.noDevices')}</p>
            ) : (
              <div className="list">
                {devices.map((d) => {
                  const isStale = stale.includes(d);
                  return (
                    <div className="list-item" key={d.deviceId}>
                      <Icon name={ROLE_ICON[d.role]} />
                      <div className="grow">
                        <div style={{ fontWeight: 600 }}>{d.from}</div>
                        <div className="label" style={isStale ? { color: 'var(--orange-soft)' } : undefined}>
                          {t(`role.${d.role}.short`)} · {isStale ? t('care.offline', { ago: ago(d.lastSeen, now) }) : t('care.seen', { ago: ago(d.lastSeen, now) })}
                          {d.battery !== undefined ? ` · ${t('care.battery', { n: d.battery })}` : ''}
                          {d.mains ? ` · ${t('care.onMains')}` : ''}
                        </div>
                      </div>
                      <span className={`dot ${isStale ? 'alarm' : 'ok'}`} />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="stack" style={{ gap: 18 }}>
          <section className="card stack" style={{ gap: 18 }}>
            <span className="eyebrow">{t('metrics.title')}</span>
            <div className="grid-2">
              <Stat value={formatMs(summary.deliveryP50)} label={t('metrics.deliveryP50')} />
              <Stat value={formatMs(summary.ackP50)} label={t('metrics.ack')} accent />
              <Stat value={formatPct(summary.deliveredShareWithinTarget)} label={t('metrics.delivery')} sub={t('metrics.deliveryTarget')} />
              <Stat
                value={variants.some((v) => v.n) ? `${variants.reduce((a, v) => a + v.woke, 0)}/${variants.reduce((a, v) => a + v.n, 0)}` : '–'}
                label={t('metrics.wake')}
                sub={t('metrics.wakeTarget')}
              />
            </div>
          </section>

          <section className="card stack" aria-label={t('care.wakeTest')}>
            <span className="eyebrow">{t('care.wakeTest')}</span>
            <p className="label">{t('care.wakeTestHint')}</p>
            <div className="row wrap">
              <label className="field" style={{ flex: 1, minWidth: 140 }}>
                <span className="label">{t('care.wakeTestAt')}</span>
                <input className="input" type="time" value={wakeAt} onChange={(e) => setWakeAt(e.target.value)} />
              </label>
              <button
                className="btn"
                style={{ alignSelf: 'flex-end' }}
                onClick={() => {
                  void arm();
                  setWakePlanned(nextTime(wakeAt));
                }}
              >
                {t('care.wakeTestSchedule')}
              </button>
              <button
                className="btn ghost"
                style={{ alignSelf: 'flex-end' }}
                onClick={() => {
                  void arm();
                  startWakeTest();
                }}
              >
                {t('care.wakeTestNow')}
              </button>
            </div>
            {wakePlanned && <span className="label">{t('care.wakeTestScheduled', { time: new Date(wakePlanned).toLocaleString() })}</span>}
            <div className="grid-2">
              {variants.map((v) => (
                <div key={v.variant} className="card tight stack" style={{ gap: 4 }}>
                  <span className="label">{t('metrics.variant', { v: v.variant })}</span>
                  <span className="title num">{formatPct(v.wakeShare)}</span>
                  <span className="label">{t('metrics.woke', { n: v.woke, total: v.n })}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card stack" aria-label={t('care.history')}>
            <span className="eyebrow">{t('care.history')}</span>
            {received.length === 0 ? (
              <p className="label">{t('care.noHistory')}</p>
            ) : (
              <div className="list">
                {received.slice(0, 8).map((r) => (
                  <div className="list-item" key={r.event.id}>
                    <span className={`dot ${r.event.urgency === 'urgent' ? 'alarm' : 'kitchen'}`} />
                    <div className="grow">
                      <div style={{ fontWeight: 600 }}>
                        {r.event.from}: {labelFor(r.event)}
                      </div>
                      <div className="label">
                        {ago(r.raisedAt, now)}
                        {r.ackBy ? ` · ${t('care.ackedBy', { name: r.ackBy })}` : ''}
                        {r.ackAt ? ` · ${formatMs(r.ackAt - r.raisedAt)}` : ''}
                      </div>
                    </div>
                    <span className="badge">{r.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {alarmFor && <AlarmTakeover record={alarmFor} now={now} onAnswer={() => answer(alarmFor)} />}
    </main>
  );
}

function nextTime(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function OpenAlert({ record, now, onAnswer }: { record: AlertRecord; now: number; onAnswer: () => void }) {
  return (
    <section className="card xl stack" style={{ gap: 16, borderColor: 'var(--orange)' }} role="alert">
      <div className="card-row">
        <div className="stack" style={{ gap: 6 }}>
          <span className="label">{labelFor(record.event)}</span>
          <h1 className="display">{t('care.needs', { from: record.event.from })}</h1>
        </div>
        <span className="huge-num num" style={{ fontSize: '2.6rem' }}>
          {clockText(now - record.raisedAt)}
        </span>
      </div>
      <StepStrip step={2} />
      <button className="btn primary xl block" onClick={onAnswer}>
        <Icon name="arrow" /> {t('care.onMyWay')}
      </button>
    </section>
  );
}

function AlarmTakeover({ record, now, onAnswer }: { record: AlertRecord; now: number; onAnswer: () => void }) {
  return (
    <div className="takeover" role="alertdialog" aria-label={t('care.needs', { from: record.event.from })}>
      <div className="row spread">
        <span className="eyebrow">{record.event.test ? t('common.test') : t('care.eyebrow')}</span>
        <span className="title num">{clockText(now - record.raisedAt)}</span>
      </div>
      <div className="stack" style={{ gap: 14 }}>
        <span className="takeover-icon">
          <Icon name={record.event.urgency === 'urgent' ? 'bell' : 'heart'} />
        </span>
        <h1 className="display" style={{ fontSize: '3.3rem' }}>
          {record.event.test ? t('care.wakeTest') : t('care.needs', { from: record.event.from })}
        </h1>
        <p className="title">{labelFor(record.event)}</p>
        {record.steps > 1 && <p className="label">{t('care.step', { n: record.steps })}</p>}
      </div>
      <button className="btn dark xl block" style={{ minHeight: 96, fontSize: '1.5rem' }} onClick={onAnswer} autoFocus>
        <Icon name="arrow" /> {t('care.onMyWay')}
      </button>
    </div>
  );
}
