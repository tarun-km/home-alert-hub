/**
 * Caregiver. Design rules:
 * - Wake a tired person: the alarm keeps going until someone answers, with vibration and light.
 * - One big answer button. "I can't go" calls the next person at once instead of leaving silence.
 * - Show silent failures: a call button or phone that stopped sending its health signal.
 * - Measure what matters on this phone's own clock: how fast calls are answered, and whether the
 *   alarm really wakes the caregiver (wake tests that compare two alarm sounds).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app-context';
import { answerTime, compareVariants, nextVariant, staleDevices } from '../core/metrics';
import type { AlarmVariant, AlertRecord, DeviceSeen, Role } from '../core/types';
import { ago, labelFor, t } from '../i18n';
import { askNotificationPermission, cannotSend, keepAwake, notify, rearmWakeLockOnVisible, speak, stopVibration, vibrate } from '../platform/device';
import { audioUnlocked, chime, startAlarm, stopAlarm, unlockAudio } from '../platform/sound';
import { Icon, type IconName } from '../ui/icons';
import { Avatar, Dur, IconButton, LinkStatus, StatCard, StepStrip, TopBar, clockText, useTick } from '../ui/kit';
import { Lens, useScene } from '../ui/SceneView';

const ROLE_ICON: Record<Role, IconName> = { call: 'bell', sound: 'ear', caregiver: 'heart', night: 'moon', relay: 'radio' };
/** After "I can't go", this phone stays quiet for a while so others can answer. */
const PASS_QUIET_MS = 100_000;
/** A wake test that is not answered in this time counts as "did not wake". */
const WAKE_GIVE_UP_MS = 3 * 60_000;

export function CaregiverRole() {
  const { settings, hub, link, demo, go, peers, wakeTests, addWakeTest, shot, version } = useApp();
  const now = useTick(1000);
  const [armed, setArmed] = useState(audioUnlocked());
  const [alarmFor, setAlarmFor] = useState<AlertRecord | null>(null);
  const [wakeAt, setWakeAt] = useState('03:00');
  const [wakePlanned, setWakePlanned] = useState<number | null>(null);
  const wakeRun = useRef<{ variant: AlarmVariant; start: number } | null>(null);
  const passedAt = useRef(new Map<string, number>());
  const warned = useRef(new Set<string>());
  const live = useRef({ settings, wakeTests });
  live.current = { settings, wakeTests };

  const ring = useCallback((record: AlertRecord) => {
    const passed = passedAt.current.get(record.event.id);
    if (passed && Date.now() - passed < PASS_QUIET_MS) return;
    const { settings: s, wakeTests: tests } = live.current;
    const variant = record.alarmVariant ?? (s.alarm.variant === 'ab' ? nextVariant(tests) : s.alarm.variant);
    record.alarmVariant = variant;
    setAlarmFor(record);
    startAlarm(variant, s.alarm.volume, (cycle) => {
      // Variant B speaks the alert between pulses.
      if (variant === 'B' && cycle % 2 === 1 && s.a11y.speech) void speak(`${record.event.from}: ${labelFor(record.event)}`, s.language);
      if (s.a11y.haptics && cycle % 3 === 0) vibrate([700, 250, 700, 250, 700]);
    });
    void notify(t('care.needs', { from: record.event.from }), labelFor(record.event));
  }, []);

  const silence = () => {
    stopAlarm();
    stopVibration();
    setAlarmFor(null);
  };

  useEffect(() => {
    if (!hub) return;
    return hub.on((e) => {
      if (e.type === 'incoming' && e.record.event.urgency !== 'info') ring(e.record);
    });
  }, [hub, ring]);

  // Someone else answered, or the person cancelled: stop ringing.
  useEffect(() => {
    if (alarmFor && ['acked', 'resolved', 'cancelled'].includes(alarmFor.status)) silence();
  }, [version, alarmFor]);

  // Stay awake while on duty, and arm the alarm where the platform allows it without a tap.
  useEffect(() => {
    void keepAwake(true);
    void unlockAudio().then((ok) => ok && setArmed(true));
    const off = rearmWakeLockOnVisible(() => true);
    return () => {
      off();
      stopAlarm();
      stopVibration();
      void keepAwake(false);
    };
  }, []);

  // ---- wake tests ----
  const startWakeTest = useCallback(() => {
    const { settings: s, wakeTests: tests } = live.current;
    const variant = s.alarm.variant === 'ab' ? nextVariant(tests) : s.alarm.variant;
    const start = Date.now();
    wakeRun.current = { variant, start };
    ring({
      event: { id: 'wake-' + start, kind: 'test', code: 'wake-test', urgency: 'urgent', deviceId: 'self', from: t('care.wakeTest'), at: start, step: 0, test: true },
      mine: false,
      status: 'delivered',
      raisedAt: start,
      deliveredTo: [],
      steps: 1,
      channels: ['siren'],
      alarmVariant: variant,
    });
  }, [ring]);

  const finishWake = (ackMs: number | null) => {
    const run = wakeRun.current;
    if (!run) return;
    addWakeTest({ at: run.start, variant: run.variant, ackMs });
    wakeRun.current = null;
  };

  useEffect(() => {
    if (wakePlanned && now >= wakePlanned) {
      setWakePlanned(null);
      startWakeTest();
    }
    if (wakeRun.current && now - wakeRun.current.start > WAKE_GIVE_UP_MS) {
      finishWake(null);
      silence();
    }
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const answer = (r: AlertRecord) => {
    silence();
    if (r.event.code === 'wake-test') finishWake(Date.now() - r.raisedAt);
    else hub?.acknowledge(r.event.id);
  };
  const pass = (r: AlertRecord) => {
    passedAt.current.set(r.event.id, Date.now());
    silence();
    hub?.pass(r.event.id);
  };
  const arm = async () => {
    setArmed(await unlockAudio());
    void askNotificationPermission();
  };

  useEffect(() => {
    if (shot === 'alert' && peers) {
      const h = setTimeout(() => peers.raise('help', 'call'), 800);
      return () => clearTimeout(h);
    }
  }, [shot, peers]);

  const list = hub?.list() ?? [];
  const received = list.filter((r) => !r.mine);
  const open = received.filter((r) => r.status === 'delivered' || r.status === 'sent');
  const going = received.filter((r) => r.status === 'acked' && now - (r.ackAt ?? 0) < 15 * 60_000);
  const devices = useMemo(() => [...(hub?.devices.values() ?? [])].sort((a, b) => a.from.localeCompare(b.from)), [hub, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const stale = staleDevices(devices, hub?.staleMs ?? Infinity, now);

  // A device that goes quiet is a failure nobody would hear: say it once, clearly.
  useEffect(() => {
    for (const d of devices) {
      const isStale = stale.includes(d) && d.role !== 'caregiver';
      if (isStale && !warned.current.has(d.deviceId)) {
        warned.current.add(d.deviceId);
        chime('error');
        void notify(t('care.deviceQuiet', { name: d.from }), t('care.offline', { ago: ago(d.lastSeen, now) }));
      } else if (!isStale) warned.current.delete(d.deviceId);
    }
  }, [now, devices, stale]);

  const variants = compareVariants(wakeTests);
  const woke = variants.reduce((a, v) => a + v.woke, 0);
  const tested = variants.reduce((a, v) => a + v.n, 0);
  const typical = answerTime(list);

  useScene(alarmFor ? { flood: 1, glow: 1.15, spin: 1.2 } : open.length ? { glow: 1, sweep: 0.7, spin: 1.3 } : { glow: armed ? 0.6 : 0.3, spin: 0.1 });

  if (alarmFor) return <Alarm record={alarmFor} now={now} onAnswer={() => answer(alarmFor)} onPass={() => pass(alarmFor)} />;

  return (
    <main className="shell" aria-label={t('role.caregiver.short')}>
      <TopBar
        title={settings.deviceName || t('care.eyebrow')}
        status={<LinkStatus state={link} demo={demo} blocked={cannotSend(settings.server)} />}
        right={
          <>
            <IconButton icon="chart" label={t('common.metrics')} onClick={() => go('metrics')} />
            <IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />
          </>
        }
      />

      <div className="cols">
        <div className="stack" style={{ gap: 16 }}>
          {open.length > 0 ? (
            open.map((r) => <OpenAlert key={r.event.id} record={r} now={now} onAnswer={() => answer(r)} />)
          ) : (
            <section className="calm">
              <Lens className="calm-lens" />
              <h1 className="mega">{t('care.allCalm')}</h1>
              <p className="body muted" style={{ maxWidth: '22em' }}>
                {armed ? t('care.allCalmSub') : t('care.notArmed')}
              </p>
            </section>
          )}

          {!armed && (
            <button className="btn primary xl block" onClick={() => void arm()}>
              <Icon name="bell" /> {t('care.arm')}
            </button>
          )}

          {going.map((r) => (
            <section key={r.event.id} className="card row lit">
              <Avatar name={r.event.from} />
              <div className="grow">
                <div className="strong">{t('care.ackedBy', { name: r.ackBy === 'phone' ? t('call.someone') : (r.ackBy ?? t('call.someone')) })}</div>
                <div className="label">
                  {r.event.from}: {labelFor(r.event)}
                </div>
              </div>
              <button className="chip" onClick={() => hub?.resolve(r.event.id)}>
                {t('care.resolve')}
              </button>
            </section>
          ))}

          <section className="stack" aria-label={t('care.devices')}>
            {devices.length === 0 ? (
              <p className="card label">{t('care.noDevices')}</p>
            ) : (
              <div className="grid-2">
                {devices.map((d) => (
                  <DeviceCard key={d.deviceId} d={d} stale={stale.includes(d)} now={now} />
                ))}
              </div>
            )}
          </section>

          {demo && peers && (
            <section className="stack" style={{ gap: 10 }}>
              <span className="label">{t('care.demoTry')}</span>
              <div className="row wrap">
                {(
                  [
                    ['help', 'call', t('need.help')],
                    ['water', 'need', t('need.water')],
                    ['device-alarm', 'device-alarm', t('device-alarm')],
                  ] as const
                ).map(([code, kind, label]) => (
                  <button key={code} className="chip" onClick={() => (void arm(), peers.raise(code, kind))}>
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="stack" style={{ gap: 16 }}>
          <div className="grid-2">
            <StatCard cap={t('care.stat.answer')} sub={t('care.stat.answerSub')} value={<Dur ms={typical} />} foot={t('care.stat.answerFoot', { n: received.filter((r) => r.ackAt).length })} icon="clock" lit={typical !== null} />
            <StatCard cap={t('care.stat.wake')} sub={t('care.stat.wakeSub')} value={tested ? <>{woke}<span className="unit">/ {tested}</span></> : '–'} foot={t('metrics.wakeTarget')} icon="moon" />
          </div>

          <section className="card xl stack" aria-label={t('care.wakeTest')} style={{ gap: 18 }}>
            <div className="stack" style={{ gap: 8 }}>
              <h2 className="title">{t('care.wakeTest')}</h2>
              <p className="label">{t('care.wakeTestHint')}</p>
            </div>
            <div className="grid-2">
              {variants.map((v) => (
                <div key={v.variant} className="row spread">
                  <span className="cap">
                    <b>{t('metrics.variant', { v: v.variant })}</b>
                    <span className="muted">{t(`care.alarm.${v.variant}`)}</span>
                  </span>
                  <span className="title num">
                    {v.woke}
                    <span className="unit">/ {v.n}</span>
                  </span>
                </div>
              ))}
            </div>
            {wakePlanned ? (
              <div className="row spread">
                <span className="strong">{t('care.wakeTestScheduled', { time: new Date(wakePlanned).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) })}</span>
                <button className="chip" onClick={() => setWakePlanned(null)}>
                  {t('common.cancel')}
                </button>
              </div>
            ) : (
              <div className="row wrap">
                <input className="input" style={{ flex: '1 1 8.5rem' }} type="time" value={wakeAt} onChange={(e) => setWakeAt(e.target.value)} aria-label={t('care.wakeTestAt')} />
                <button className="btn" onClick={() => (void arm(), setWakePlanned(nextTime(wakeAt)))}>
                  {t('care.wakeTestSchedule')}
                </button>
                <button className="btn ghost" onClick={() => (void arm(), startWakeTest())}>
                  {t('care.wakeTestNow')}
                </button>
              </div>
            )}
          </section>

          {received.length > 0 && (
            <section className="card stack" aria-label={t('care.history')}>
              <span className="eyebrow">{t('care.history')}</span>
              <div className="list">
                {received.slice(0, 8).map((r) => (
                  <div className="list-item" key={r.event.id}>
                    <span className={`dot ${r.event.urgency === 'urgent' ? 'alarm' : 'kitchen'}`} style={{ margin: 0 }} />
                    <div className="grow">
                      <div className="strong">
                        {r.event.from}: {labelFor(r.event)}
                      </div>
                      <div className="label">
                        {ago(r.raisedAt, now)}, {t(`status.${r.status}`)}
                      </div>
                    </div>
                    {r.ackAt && r.deliveredAt && (
                      <span className="subtitle num">
                        <Dur ms={Math.max(0, r.ackAt - r.deliveredAt)} />
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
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

function DeviceCard({ d, stale, now }: { d: DeviceSeen; stale: boolean; now: number }) {
  const power = [d.battery !== undefined ? t('care.battery', { n: d.battery }) : '', d.mains ? t('care.onMains') : d.mains === false ? t('care.onBattery') : ''].filter(Boolean).join(', ');
  return (
    <div className={`card stack ${stale ? 'lit' : ''}`} style={{ minHeight: 158, justifyContent: 'space-between' }}>
      <div className="row spread top">
        <span className="disc">
          <Icon name={ROLE_ICON[d.role]} />
        </span>
        <span className={`dot ${stale ? 'alarm' : 'ok'}`} style={{ margin: 6 }} />
      </div>
      <div className="stack" style={{ gap: 4 }}>
        <span className="subtitle">{d.from}</span>
        <span className="label">{stale ? t('care.offline', { ago: ago(d.lastSeen, now) }) : power || t('care.seen', { ago: ago(d.lastSeen, now) })}</span>
      </div>
    </div>
  );
}

function OpenAlert({ record, now, onAnswer }: { record: AlertRecord; now: number; onAnswer: () => void }) {
  return (
    <section className="card xl lit stack" style={{ gap: 20 }} role="alert">
      <div className="row spread top">
        <span className="cap">
          <b>{labelFor(record.event)}</b>
          {!!record.passedBy?.length && <span className="muted">{t('care.passed')}</span>}
        </span>
        <span className="title num">{clockText(now - record.raisedAt)}</span>
      </div>
      <h1 className="display">{t('care.needs', { from: record.event.from })}</h1>
      <StepStrip step={2} />
      <button className="btn primary xl block" onClick={onAnswer}>
        {t('care.onMyWay')} <Icon name="arrow" />
      </button>
    </section>
  );
}

/** The alarm. Readable at arm's length by someone who was asleep two seconds ago. */
function Alarm({ record, now, onAnswer, onPass }: { record: AlertRecord; now: number; onAnswer: () => void; onPass: () => void }) {
  const test = record.event.test;
  // On the Windows app, Enter or Space answers: no hunting for the mouse at 3 am.
  const answer = useRef(onAnswer);
  answer.current = onAnswer;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      answer.current();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <div className="full on-light" role="alertdialog" aria-modal="true" aria-label={t('care.needs', { from: record.event.from })}>
      <div className="row spread">
        <span className="eyebrow">{record.steps > 1 ? t('care.step', { n: record.steps }) : test ? t('common.test') : labelFor(record.event)}</span>
        <span className="title num">{clockText(now - record.raisedAt)}</span>
      </div>
      <Lens className="call-lens" style={{ margin: '3vh auto 0', width: 'min(52vw, 30vh, 320px)' }}>
        <Icon name="bell" />
      </Lens>
      <div className="push stack" style={{ gap: 28 }}>
        <div className="stack">
          <h1 className="mega">{record.event.code === 'wake-test' ? t('care.wakeTest') : t('care.needs', { from: record.event.from })}</h1>
          {record.event.kind !== 'call' && !test && <p className="title">{labelFor(record.event)}</p>}
        </div>
        <div className="stack">
          <button className="btn dark hero-btn block" onClick={onAnswer}>
            {t(record.event.code === 'wake-test' ? 'care.awake' : 'care.onMyWay')} <Icon name="arrow" />
          </button>
          {!test && (
            <button className="btn ghost xl block" onClick={onPass}>
              {t('care.cantGo')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
