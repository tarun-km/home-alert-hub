/** UI building blocks shared by every role. */
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from './icons';
import { t } from '../i18n';
import type { LinkState } from '../core/transport';

export function TopBar({ title, status, right }: { title: string; status?: ReactNode; right?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="brand">
        <Logo size={38} />
        <div>
          <div className="brand-name">{title}</div>
          {status}
        </div>
      </div>
      <div className="topbar-actions">{right}</div>
    </header>
  );
}

export function PageBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="row" style={{ gap: 14 }}>
      <span className="topbar">
        <IconButton icon="back" label={t('common.back')} onClick={onBack} />
      </span>
      <span className="subtitle">{title}</span>
    </header>
  );
}

export function IconButton({ icon, label, onClick, className = '' }: { icon: IconName; label: string; onClick: () => void; className?: string }) {
  return (
    <button className={`btn icon-btn ${className}`} onClick={onClick} aria-label={label} title={label} data-noscan>
      <Icon name={icon} />
    </button>
  );
}

export function LinkStatus({ state, demo, smsReady, blocked }: { state: LinkState | 'none'; demo?: boolean; smsReady?: boolean; blocked?: boolean }) {
  const map = {
    open: { dot: 'ok', text: t('link.open') },
    connecting: { dot: 'kitchen', text: t('link.connecting') },
    offline: { dot: 'alarm', text: smsReady ? t('link.offline.sms') : t('link.offline') },
    none: { dot: 'info', text: t('link.notSetup') },
  } as const;
  const m = blocked && !demo ? { dot: 'alarm', text: t('link.cannotSend') } : map[state];
  return (
    <span className="status" role="status" aria-live="polite">
      <span className={`dot ${m.dot}`} />
      {demo ? t('common.demo') : m.text}
    </span>
  );
}

/**
 * The telemetry bar from the reference card: fine ticks, solid white runs where something is
 * happening, taller orange blocks where something was detected. `levels` are 0..1.
 */
export function Strip({ levels, marks = [], threshold = 0.35, label }: { levels: number[]; marks?: number[]; threshold?: number; label?: string }) {
  const marked = new Set(marks);
  return (
    <svg
      className="strip"
      viewBox={`0 0 ${levels.length * 6} 20`}
      preserveAspectRatio="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {levels.map((v, i) =>
        marked.has(i) ? (
          <rect key={i} className="h" x={i * 6 - 0.2} y={2} width={6.4} height={16} />
        ) : v >= threshold ? (
          <rect key={i} className="f" x={i * 6 - 0.2} y={6.5} width={6.4} height={7} />
        ) : (
          <rect key={i} className="t" x={i * 6 + 2} y={6} width={1.7} height={8} />
        ),
      )}
    </svg>
  );
}

/** Progress of a call on the same strip: sent, seen, coming. */
export function StepStrip({ step }: { step: number }) {
  const per = 18;
  const levels = Array.from({ length: per * 3 }, (_, i) => (i < step * per - 1 ? 1 : 0));
  const head = step * per;
  const marks = step >= 3 ? [per * 3 - 4, per * 3 - 3, per * 3 - 2, per * 3 - 1] : [head, head + 2, head + 3];
  return (
    <div className="stack" style={{ gap: 14 }}>
      <Strip levels={levels} marks={marks} threshold={0.5} />
      <div className="legend">
        {(['sent', 'seen', 'coming'] as const).map((k, i) => (
          <span key={k} className={step > i ? 'strong' : 'todo'}>
            <span className="dot" style={step > i ? undefined : { opacity: 0.4 }} />
            {t(`call.step.${k}`)}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Pills<T extends string | number>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="pills" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} aria-pressed={o.value === value} onClick={() => onChange(o.value)} data-noscan>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className="toggle" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} data-noscan />;
}

export function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="list-item">
      <div className="grow">
        <div className="strong">{label}</div>
        {hint && <div className="label">{hint}</div>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

/** Tall stat card: italic caption on top, big light numeral, one line of meaning at the foot. */
export function StatCard({ cap, sub, value, foot, icon = 'spark', lit, wide }: { cap: string; sub?: string; value: ReactNode; foot?: string; icon?: IconName; lit?: boolean; wide?: boolean }) {
  return (
    <div className={`card stat ${lit ? 'lit' : ''} ${wide ? 'span' : ''}`}>
      <span className="cap">
        <b>{cap}</b>
        {sub && <span className="muted">{sub}</span>}
      </span>
      <span className="big-num num">{value}</span>
      {foot && (
        <span className="row label">
          <span className={`disc ${lit ? 'fire' : ''}`}>
            <Icon name={icon} />
          </span>
          {foot}
        </span>
      )}
    </div>
  );
}

export function Corners() {
  return (
    <>
      <span className="corner tl" />
      <span className="corner tr" />
      <span className="corner bl" />
      <span className="corner br" />
    </>
  );
}

export function Avatar({ name, off }: { name: string; off?: boolean }) {
  return (
    <span className={`avatar ${off ? 'off' : ''}`} aria-hidden="true">
      {[...(name.trim() || '?')][0].toUpperCase()}
    </span>
  );
}

export function Ring({ progress }: { progress: number }) {
  if (progress <= 0) return null;
  const r = 47;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ring" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - progress)} />
    </svg>
  );
}

export function Modal({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose} data-noscan>
      <div className="modal" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

/** Re-render every `ms` so "2 min ago" labels stay true. */
export function useTick(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(h);
  }, [ms]);
  return now;
}

/** A duration with a small unit, e.g. 0.6 s, 38 s, 2:05 min. */
export function Dur({ ms }: { ms: number | null | undefined }) {
  if (ms === null || ms === undefined) return <>–</>;
  const [v, u] = ms < 10_000 ? [(ms / 1000).toFixed(1), 's'] : ms < 60_000 ? [String(Math.round(ms / 1000)), 's'] : [clockText(ms), 'min'];
  return (
    <>
      {v}
      <span className="unit">{u}</span>
    </>
  );
}

export function Pct({ x }: { x: number | null | undefined }) {
  if (x === null || x === undefined) return <>–</>;
  return (
    <>
      {Math.round(x * 100)}
      <span className="unit">%</span>
    </>
  );
}

export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
