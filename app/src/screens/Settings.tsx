import { useState, type ReactNode } from 'react';
import { useApp } from '../app-context';
import { NEEDS } from '../core/catalog';
import { describeLadder } from '../core/escalation';
import { formatTopic, parseHouseholdCode } from '../core/ids';
import { toCsv } from '../core/metrics';
import { clearAll } from '../core/store';
import type { InputMode, Role, Settings } from '../core/types';
import { isDemo } from '../demo';
import { LANGUAGES, t } from '../i18n';
import { smsAvailable } from '../platform/device';
import { Icon } from '../ui/icons';
import { PageBar, Pills, ToggleRow } from '../ui/kit';
import { useScene } from '../ui/SceneView';
import { Qr } from '../ui/Qr';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card xl stack" style={{ gap: 18 }}>
      <h2 className="title">{title}</h2>
      {children}
    </section>
  );
}

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span className="row spread">
        <span>{label}</span>
        <span className="subtitle num">
          {value}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function SettingsScreen() {
  const { settings, update, go, hub } = useApp();
  useScene({ glow: 0.5, spin: 0.05, y: 1.15 });
  const [confirmReset, setConfirmReset] = useState(false);
  const [testSent, setTestSent] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');
  const a = settings.a11y;
  const i = settings.input;
  const setA = (patch: Partial<Settings['a11y']>) => update((s) => ({ ...s, a11y: { ...s.a11y, ...patch } }));
  const setI = (patch: Partial<Settings['input']>) => update((s) => ({ ...s, input: { ...s.input, ...patch } }));

  const exportCsv = () => {
    const blob = new Blob([toCsv(hub?.list() ?? [])], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `home-alert-hub-log-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const selfTest = () => {
    hub?.raise({ kind: 'test', code: 'self-test', urgency: 'normal', test: true });
    setTestSent(true);
    setTimeout(() => setTestSent(false), 4000);
  };

  return (
    <main className="shell narrow" aria-label={t('settings.title')}>
      <PageBar title={t('settings.title')} onBack={() => go('home')} />
      <button className="card row" style={{ border: 0, cursor: 'pointer', textAlign: 'left' }} onClick={() => go('metrics')}>
        <span className="disc fire">
          <Icon name="chart" />
        </span>
        <span className="subtitle grow">{t('metrics.title')}</span>
        <Icon name="arrow" />
      </button>

      <Section title={t('settings.role')}>
        <div className="grid-2" role="group" aria-label={t('settings.role')}>
          {(['call', 'sound', 'caregiver', 'night', 'relay'] as Role[]).map((r) => (
            <button key={r} className="choice" aria-pressed={settings.role === r} onClick={() => update({ role: r })}>
              {t(`role.${r}.short`)}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="label">{t('settings.name')}</span>
          <input className="input" value={settings.deviceName} onChange={(e) => update({ deviceName: e.target.value })} />
        </label>
        <div className="field">
          <span className="label">{t('settings.language')}</span>
          <Pills label={t('settings.language')} value={settings.language} onChange={(language) => update({ language })} options={LANGUAGES.map((l) => ({ value: l.code, label: l.name }))} />
        </div>
      </Section>

      <Section title={t('settings.a11y')}>
        <div className="field">
          <span>{t('settings.textSize')}</span>
          <Pills label={t('settings.textSize')} value={a.textScale} onChange={(textScale) => setA({ textScale })} options={[1, 1.25, 1.5, 2].map((v) => ({ value: v, label: `${Math.round(v * 100)}%` }))} />
        </div>
        <div className="list">
          <ToggleRow label={t('settings.contrast')} checked={a.contrast === 'high'} onChange={(v) => setA({ contrast: v ? 'high' : 'standard' })} />
          <ToggleRow label={t('settings.motion')} checked={a.reduceMotion} onChange={(reduceMotion) => setA({ reduceMotion })} />
          <ToggleRow label={t('settings.speech')} checked={a.speech} onChange={(speech) => setA({ speech })} />
          <ToggleRow label={t('settings.haptics')} checked={a.haptics} onChange={(haptics) => setA({ haptics })} />
          <ToggleRow label={t('settings.torch')} checked={a.torch} onChange={(torch) => setA({ torch })} />
        </div>
      </Section>

      {settings.role === 'call' && (
        <Section title={t('settings.input')}>
          <div className="stack">
            {(['direct', 'scan', 'step', 'dwell', 'touch'] as InputMode[]).map((m) => (
              <button key={m} className="choice" aria-pressed={i.mode === m} onClick={() => setI({ mode: m })}>
                {t(`setup.mode.${m}`)}
              </button>
            ))}
          </div>
          {i.mode === 'scan' && <Slider label={t('settings.scanSpeed')} value={i.scanMs / 1000} min={0.6} max={5} step={0.1} unit=" s" onChange={(v) => setI({ scanMs: Math.round(v * 1000) })} />}
          {i.mode === 'dwell' && <Slider label={t('settings.dwell')} value={i.dwellMs / 1000} min={0.5} max={4} step={0.1} unit=" s" onChange={(v) => setI({ dwellMs: Math.round(v * 1000) })} />}
          <Slider label={t('settings.debounce')} value={i.debounceMs / 1000} min={0} max={3} step={0.1} unit=" s" onChange={(v) => setI({ debounceMs: Math.round(v * 1000) })} />
          <Slider label={t('settings.hold')} value={i.holdMs / 1000} min={0} max={3} step={0.1} unit=" s" onChange={(v) => setI({ holdMs: Math.round(v * 1000) })} />
          <Slider label={t('settings.confirm')} value={i.confirmSec} min={0} max={10} step={1} unit=" s" onChange={(confirmSec) => setI({ confirmSec })} />
          <span className="label">{t('settings.needs')}</span>
          <div className="row wrap">
            {NEEDS.map((n) => {
              const on = settings.needs.includes(n.code);
              return (
                <button
                  key={n.code}
                  className="chip"
                  aria-pressed={on}
                  onClick={() => update((s) => ({ ...s, needs: on ? s.needs.filter((x) => x !== n.code) : [...s.needs, n.code] }))}
                >
                  {t(`need.${n.code}`)}
                </button>
              );
            })}
          </div>
        </Section>
      )}

      {settings.role !== 'caregiver' && (
        <Section title={t('settings.escalation')}>
          <div className="list">
            {describeLadder(settings.ladder).map((line, n) => (
              <div key={line} className="list-item">
                <span className={`disc ${n ? '' : 'fire'}`}>{n + 1}</span>
                <span className="grow">{line}</span>
              </div>
            ))}
          </div>
          <label className="field">
            <span>{t('settings.sms')}</span>
            <input
              className="input"
              inputMode="tel"
              value={settings.smsNumbers.join(', ')}
              placeholder={t('settings.smsPlaceholder')}
              onChange={(e) => update({ smsNumbers: e.target.value.split(/[,;]/).map((x) => x.trim()).filter(Boolean) })}
            />
            <span className="label">{smsAvailable() ? t('settings.smsHint') : t('settings.smsNo')}</span>
          </label>
        </Section>
      )}

      {settings.role === 'caregiver' && (
        <Section title={t('settings.alarm')}>
          <div className="stack">
            {(['ab', 'A', 'B'] as const).map((v) => (
              <button key={v} className="choice" aria-pressed={settings.alarm.variant === v} onClick={() => update((s) => ({ ...s, alarm: { ...s.alarm, variant: v } }))}>
                {t(`settings.alarm.${v}`)}
              </button>
            ))}
          </div>
          <Slider label={t('care.alarmVolume')} value={Math.round(settings.alarm.volume * 100)} min={20} max={100} step={5} unit="%" onChange={(v) => update((s) => ({ ...s, alarm: { ...s.alarm, volume: v / 100 } }))} />
        </Section>
      )}

      <Section title={t('settings.household')}>
        {isDemo(settings) ? (
          <span className="badge">{t('common.demo')}</span>
        ) : (
          <>
            <span className="code">{formatTopic(settings.topic)}</span>
            <Qr text={`${settings.server}/${settings.topic}`} label={t('settings.code')} />
            <span className="label">{t('setup.ntfyApp')}</span>
          </>
        )}
        <label className="field">
          <span className="label">{t('setup.join')}</span>
          <div className="row">
            <input className="input code" style={{ flex: 1 }} value={codeDraft} placeholder={t('setup.codePlaceholder')} onChange={(e) => setCodeDraft(e.target.value)} />
            <button
              className="btn"
              disabled={!parseHouseholdCode(codeDraft, settings.server)}
              onClick={() => {
                const p = parseHouseholdCode(codeDraft, settings.server);
                if (p) update({ topic: p.topic, server: p.server });
                setCodeDraft('');
              }}
            >
              {t('common.save')}
            </button>
          </div>
        </label>
        <label className="field">
          <span className="label">{t('settings.server')}</span>
          <input className="input" value={settings.server} onChange={(e) => update({ server: e.target.value.trim() })} />
        </label>
        <label className="field">
          <span className="label">{t('settings.token')}</span>
          <input className="input" type="password" value={settings.token} onChange={(e) => update({ token: e.target.value.trim() })} />
        </label>
        <button className="btn primary block" onClick={selfTest} disabled={!hub}>
          <Icon name="check" /> {testSent ? t('settings.selfTestSent') : t('settings.selfTest')}
        </button>
      </Section>

      <Section title={t('settings.data')}>
        <button className="btn block" onClick={exportCsv}>
          {t('settings.export')}
        </button>
        <button
          className={`btn block ${confirmReset ? 'primary' : 'ghost'}`}
          onClick={() => {
            if (!confirmReset) return setConfirmReset(true);
            clearAll();
            window.location.reload();
          }}
        >
          {confirmReset ? t('settings.resetConfirm') : t('settings.reset')}
        </button>
      </Section>

      <Section title={t('settings.about')}>
        <p className="body">{t('settings.disclaimer')}</p>
        <p className="label">Home Alert Hub 0.2.0 · MIT · github.com/tarun-km/home-alert-hub</p>
      </Section>
    </main>
  );
}
