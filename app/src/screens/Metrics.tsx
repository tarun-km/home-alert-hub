/**
 * "Is it working?" Product metrics against the README targets, plus design metrics: how much
 * effort the interface costs the person, and the accessibility checks the design must pass.
 */
import { useEffect } from 'react';
import { useApp } from '../app-context';
import { RESERVED_FOR_ALERTS } from '../core/budget';
import { TARGETS, answerTime, compareVariants, soundPrecision, summariseAlerts } from '../core/metrics';
import { t } from '../i18n';
import { DESIGN_CHECKS } from '../ui/design-metrics';
import { Dur, PageBar, Pct, StatCard, Strip, useTick } from '../ui/kit';
import { Lens, useScene } from '../ui/SceneView';

const STRIP = 60;

export function MetricsScreen() {
  const { hub, go, wakeTests, soundEvents, settings, demo, shot } = useApp();
  const now = useTick(2000);
  const records = hub?.list() ?? [];
  const caregiver = settings.role === 'caregiver';
  const s = summariseAlerts(records, now);
  const variants = compareVariants(wakeTests);
  const sounds = soundPrecision(soundEvents);
  const testDue = s.daysSinceTest === null || s.daysSinceTest > TARGETS.selfTestEveryDays;
  const good = s.deliveredShareWithinTarget !== null && s.deliveredShareWithinTarget >= TARGETS.deliveryShare;
  const quota = hub?.quota ?? null;

  useScene({ glow: good || caregiver ? 0.8 : 0.45, spin: 0.08 });

  // Demo walkthrough: send alerts through the simulated household to fill the page.
  useEffect(() => {
    if (!demo || shot !== 'seed' || !hub) return;
    const timers = Array.from({ length: 8 }, (_, i) =>
      setTimeout(() => hub.raise({ kind: i % 3 ? 'need' : 'call', code: i % 3 ? 'water' : 'help', urgency: 'urgent', inputMs: 700 + i * 110 }), 200 + i * 400),
    );
    return () => timers.forEach(clearTimeout);
  }, [demo, shot, hub]);

  // One segment per alert: white arrived in time, orange arrived late or never.
  const recent = records.filter((r) => r.mine && r.status !== 'sending').slice(0, STRIP).reverse();
  const pad = STRIP - recent.length;
  const late = (r: (typeof recent)[number]) => !r.deliveredAt || r.deliveredAt - r.raisedAt > TARGETS.deliveryWithinSec * 1000;
  const levels = [...Array<number>(pad).fill(0), ...recent.map(() => 1)];
  const marks = recent.flatMap((r, i) => (late(r) ? [i + pad] : []));

  return (
    <main className="shell" aria-label={t('metrics.title')}>
      <PageBar title={demo ? t('common.demo') : t('common.metrics')} onBack={() => go('home')} />
      <div className="cols">
        <div className="stack" style={{ gap: 16 }}>
          <section className="calm">
            <Lens className="calm-lens" />
            <h1 className="display">{t('metrics.title')}</h1>
            <p className="label" style={{ maxWidth: '24em' }}>
              {t('metrics.sub')}
            </p>
          </section>

          {caregiver ? (
            <div className="grid-2">
              <StatCard cap={t('care.stat.answer')} sub={t('care.stat.answerSub')} value={<Dur ms={answerTime(records)} />} icon="clock" lit />
              <StatCard cap={t('metrics.received')} sub={t('metrics.receivedSub')} value={records.filter((r) => !r.mine).length} icon="bell" />
            </div>
          ) : (
            <>
              <section className={`card xl stack ${good ? 'lit' : ''}`} style={{ gap: 20 }}>
                <span className="cap">
                  <b>{t('metrics.delivered')}</b>
                  <span className="muted">{t('metrics.deliveredSub')}</span>
                </span>
                <div className="row spread end">
                  <span className="huge-num num">
                    <Pct x={s.deliveredShareWithinTarget} />
                  </span>
                  <span className="label" style={{ textAlign: 'right' }}>
                    {t('metrics.deliveryTarget')}
                    <br />
                    {t('metrics.alerts', { n: s.total, t: s.tests })}
                  </span>
                </div>
                <Strip levels={levels} marks={marks} threshold={0.5} />
                {s.total > 0 && s.deliveredShareWithinTarget === 0 && <p className="label">{t('metrics.needsApp')}</p>}
              </section>
              <div className="grid-2">
                <StatCard cap={t('metrics.speed')} sub={t('metrics.speedSub')} value={<Dur ms={s.deliveryP50} />} foot={s.deliveryP95 !== null ? t('metrics.slowest', { s: (s.deliveryP95 / 1000).toFixed(1) }) : undefined} icon="bolt" />
                <StatCard cap={t('metrics.answer')} sub={t('metrics.answerSub')} value={<Dur ms={s.ackP50} />} foot={s.ackShareWithinTarget !== null ? t('metrics.answeredShare', { n: Math.round(s.ackShareWithinTarget * 100) }) : undefined} icon="heart" />
                <StatCard cap={t('metrics.effort')} sub={t('metrics.effortSub')} value={<Dur ms={s.inputP50} />} foot={t('metrics.effortFoot')} icon="bell" />
                <StatCard cap={t('metrics.false')} sub={t('metrics.falseSub')} value={<Pct x={s.falseAlarmShare} />} foot={s.escalatedShare !== null ? t('metrics.escalatedShare', { n: Math.round(s.escalatedShare * 100) }) : undefined} icon="x" />
              </div>
            </>
          )}
        </div>

        <div className="stack" style={{ gap: 16 }}>
          {!caregiver && (
            <section className={`card xl stack ${testDue ? 'lit' : ''}`} style={{ gap: 18 }}>
              <span className="cap">
                <b>{testDue ? t('metrics.selfTestDue') : t('metrics.selfTest')}</b>
                <span className="muted">{s.daysSinceTest === null ? t('metrics.neverTested') : t('metrics.daysAgo', { n: Math.floor(s.daysSinceTest) })}</span>
              </span>
              <button className="btn primary xl block" onClick={() => hub?.raise({ kind: 'test', code: 'self-test', urgency: 'normal', test: true })} disabled={!hub}>
                {t('settings.selfTest')}
              </button>
            </section>
          )}

          {(caregiver || wakeTests.length > 0) && (
            <section className="card stack">
              <span className="eyebrow">{t('metrics.wake')}</span>
              <div className="grid-2">
                {variants.map((v) => (
                  <StatCard key={v.variant} cap={t('metrics.variant', { v: v.variant })} sub={t(`care.alarm.${v.variant}`)} value={<Pct x={v.wakeShare} />} foot={t('metrics.woke', { n: v.woke, total: v.n })} icon="moon" />
                ))}
              </div>
            </section>
          )}

          {sounds.length > 0 && (
            <section className="card stack">
              <span className="eyebrow">{t('metrics.soundPrecision')}</span>
              <span className="label">{t('metrics.soundHint')}</span>
              <div className="list">
                {sounds.map((x) => (
                  <div className="list-item" key={x.code}>
                    <div className="grow strong">{x.label}</div>
                    <span className="label">{t('metrics.heard', { n: x.detections })}</span>
                    <span className="title num">
                      <Pct x={x.precision} />
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {quota && (
            <section className={`card stack ${quota.remaining < RESERVED_FOR_ALERTS ? 'lit' : ''}`}>
              <div className="row spread end">
                <span className="cap">
                  <b>{t('metrics.quota')}</b>
                  <span className="muted">{t('metrics.quotaSub')}</span>
                </span>
                <span className="title num">
                  {quota.remaining}
                  <span className="unit">/ {quota.limit}</span>
                </span>
              </div>
              <Strip levels={Array.from({ length: 40 }, (_, i) => (i / 40 < quota.remaining / quota.limit ? 1 : 0))} threshold={0.5} />
              {quota.remaining < RESERVED_FOR_ALERTS && <p className="label">{t('metrics.quotaLow')}</p>}
            </section>
          )}

          <section className="card stack">
            <span className="eyebrow">{t('metrics.design')}</span>
            <div className="list">
              {DESIGN_CHECKS.map((c) => (
                <div className="list-item" key={c.name}>
                  <span className={`dot ${c.pass ? 'ok' : 'alarm'}`} style={{ margin: 0 }} />
                  <div className="grow">
                    <div className="strong">{c.name}</div>
                    <div className="label">{c.detail}</div>
                  </div>
                  <span className="subtitle num">{c.value}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
