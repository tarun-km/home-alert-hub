/**
 * "Is it working?" Product metrics against the README targets, plus design metrics: how much
 * effort the interface costs the person, and the accessibility checks the design must pass.
 */
import { useEffect } from 'react';
import { useApp } from '../app-context';
import { TARGETS, compareVariants, soundPrecision, summariseAlerts } from '../core/metrics';
import { t } from '../i18n';
import { DESIGN_CHECKS } from '../ui/design-metrics';
import { IconButton, Stat, Strip, formatMs, formatPct, useTick } from '../ui/kit';

export function MetricsScreen() {
  const { hub, go, wakeTests, soundEvents, settings, demo, shot } = useApp();

  // Demo walkthrough: send a few test alerts through the simulated household to fill the charts.
  useEffect(() => {
    if (!demo || shot !== 'seed' || !hub) return;
    const timers = Array.from({ length: 8 }, (_, i) =>
      setTimeout(() => hub.raise({ kind: i % 3 ? 'need' : 'call', code: i % 3 ? 'water' : 'help', urgency: 'urgent', inputMs: 900 + i * 140 }), 200 + i * 400),
    );
    return () => timers.forEach(clearTimeout);
  }, [demo, shot, hub]);
  const now = useTick(5000);
  const records = hub?.list() ?? [];
  const caregiver = settings.role === 'caregiver';
  const s = summariseAlerts(caregiver ? records.map((r) => ({ ...r, mine: true })) : records, now);
  const variants = compareVariants(wakeTests);
  const sounds = soundPrecision(soundEvents);
  const testDue = s.daysSinceTest === null || s.daysSinceTest > TARGETS.selfTestEveryDays;

  // Delivery times of the last 48 alerts as a strip: white within target, orange over.
  const recent = records.filter((r) => r.deliveredAt).slice(0, 48).reverse();
  const levels = recent.map((r) => Math.min(1, (r.deliveredAt! - r.raisedAt) / (TARGETS.deliveryWithinSec * 1000)));
  const marks = recent.map((r, i) => (r.deliveredAt! - r.raisedAt > TARGETS.deliveryWithinSec * 1000 ? i : -1)).filter((i) => i >= 0);

  return (
    <main className="shell" aria-label={t('metrics.title')}>
      <header className="topbar">
        <IconButton icon="back" label={t('common.back')} onClick={() => go('home')} />
        <h1 className="subtitle">{t('common.metrics')}</h1>
        <span style={{ width: 56 }} />
      </header>
      <section className="stack" style={{ gap: 8 }}>
        <h1 className="display">{t('metrics.title')}</h1>
        <p className="label">{t('metrics.sub')}</p>
        <p className="label">
          {t('metrics.alerts', { n: s.total, t: s.tests })}
          {demo ? ` · ${t('common.demo')}` : ''}
        </p>
      </section>

      <section className="card xl stack" style={{ gap: 18 }}>
        <div className="card-row">
          <Stat value={formatPct(s.deliveredShareWithinTarget)} label={t('metrics.delivery')} sub={t('metrics.deliveryTarget')} accent={s.deliveredShareWithinTarget !== null && s.deliveredShareWithinTarget < TARGETS.deliveryShare} />
          <Stat value={formatMs(s.deliveryP50)} label={t('metrics.deliveryP50')} sub={`${t('metrics.deliveryP95')}: ${formatMs(s.deliveryP95)}`} />
        </div>
        {levels.length > 0 && <Strip levels={levels.length < 48 ? [...Array(48 - levels.length).fill(0), ...levels] : levels} marks={marks.map((m) => m + Math.max(0, 48 - levels.length))} threshold={0.01} />}
        <div className="grid-2">
          <Stat value={formatMs(s.serverP50)} label={t('metrics.server')} />
          <Stat value={formatMs(s.ackP50)} label={t('metrics.ack')} sub={`${t('metrics.ackWithin')}: ${formatPct(s.ackShareWithinTarget)}`} />
          <Stat value={formatPct(s.escalatedShare)} label={t('metrics.escalated')} />
          <Stat value={formatPct(s.falseAlarmShare)} label={t('metrics.falseAlarms')} />
        </div>
      </section>

      {!caregiver && (
        <section className="card stack">
          <span className="eyebrow">{t('metrics.input')}</span>
          <Stat value={formatMs(s.inputP50)} label={t('metrics.inputHint')} />
        </section>
      )}

      <section className="card stack" style={testDue ? { borderColor: 'var(--orange)' } : undefined}>
        <span className="eyebrow">{testDue ? t('metrics.selfTestDue') : t('metrics.selfTest')}</span>
        <div className="title">{s.daysSinceTest === null ? t('metrics.never') : t('metrics.daysAgo', { n: Math.floor(s.daysSinceTest) })}</div>
        <button className="btn primary" onClick={() => hub?.raise({ kind: 'test', code: 'self-test', urgency: 'normal', test: true })} disabled={!hub}>
          {t('settings.selfTest')}
        </button>
      </section>

      <section className="card stack">
        <span className="eyebrow">{t('metrics.wake')}</span>
        <span className="label">{t('metrics.wakeTarget')}</span>
        <div className="grid-2">
          {variants.map((v) => (
            <div key={v.variant} className="stack" style={{ gap: 4 }}>
              <span className="label">{t('metrics.variant', { v: v.variant })}</span>
              <span className="big-num num">{formatPct(v.wakeShare)}</span>
              <span className="label">
                {t('metrics.woke', { n: v.woke, total: v.n })} · {formatMs(v.ackP50)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {sounds.length > 0 && (
        <section className="card stack">
          <span className="eyebrow">{t('metrics.soundPrecision')}</span>
          <span className="label">{t('metrics.soundHint')}</span>
          <div className="list">
            {sounds.map((x) => (
              <div className="list-item" key={x.code}>
                <div className="grow">{x.label}</div>
                <span className="num">
                  {formatPct(x.precision)} · {x.detections}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card stack">
        <span className="eyebrow">{t('metrics.design')}</span>
        <div className="list">
          {DESIGN_CHECKS.map((c) => (
            <div className="list-item" key={c.name}>
              <span className={`dot ${c.pass ? 'ok' : 'alarm'}`} />
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{c.name}</div>
                <div className="label">{c.detail}</div>
              </div>
              <span className="num">{c.value}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
