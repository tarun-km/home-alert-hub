/** UI building blocks shared by every role. */
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from './icons';
import { t } from '../i18n';
import type { LinkState } from '../core/transport';

export function Backdrop() {
  return <div className="backdrop" aria-hidden="true" />;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="eyebrow">{children}</span>;
}

export function TopBar({
  eyebrow,
  right,
}: {
  eyebrow?: string;
  right?: ReactNode;
}) {
  return (
    <header className="topbar">
      <div className="brand">
        <span style={{ color: 'var(--ink)' }}>
          <Logo size={30} />
        </span>
        <span>{eyebrow ?? t('appName')}</span>
      </div>
      <div className="topbar-actions">{right}</div>
    </header>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  className = '',
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button className={`btn icon-btn ${className}`} onClick={onClick} aria-label={label} title={label} data-noscan>
      <Icon name={icon} />
    </button>
  );
}

export function LinkStatus({ state, demo, smsReady }: { state: LinkState | 'none'; demo?: boolean; smsReady?: boolean }) {
  const map = {
    open: { dot: 'ok', text: t('link.open') },
    connecting: { dot: 'kitchen', text: t('link.connecting') },
    offline: { dot: 'alarm', text: smsReady ? t('link.offline.sms') : t('link.offline') },
    none: { dot: 'info', text: t('link.notSetup') },
  } as const;
  const m = map[state];
  return (
    <span className="status live" role="status" aria-live="polite">
      <span className={`dot ${m.dot}`} />
      {demo ? `${t('common.demo')} · ${m.text}` : m.text}
    </span>
  );
}

/**
 * The segmented telemetry bar from the reference card. `levels` are 0..1 per segment;
 * segments above `threshold` light white, `marks` are orange (detected events / done steps).
 */
export function Strip({
  levels,
  marks = [],
  threshold = 0.35,
  label,
}: {
  levels: number[];
  marks?: number[];
  threshold?: number;
  label?: string;
}) {
  const markSet = new Set(marks);
  return (
    <div className="strip" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {levels.map((v, i) => (
        <i key={i} className={markSet.has(i) ? 'mark' : v >= threshold ? 'on' : ''} />
      ))}
    </div>
  );
}

/** Step progress drawn with the same strip: Sent > Seen > Coming. */
export function StepStrip({ step, total = 3 }: { step: number; total?: number }) {
  const per = 16;
  const levels: number[] = [];
  const marks: number[] = [];
  for (let s = 0; s < total; s++) {
    for (let i = 0; i < per; i++) {
      const idx = s * per + i;
      levels.push(s < step ? 1 : 0);
      // The step in progress shows an orange lead; when every step is done the last one turns orange.
      if ((s === step && i < 5) || (step >= total && s === total - 1)) marks.push(idx);
    }
  }
  return <Strip levels={levels} marks={marks} threshold={0.5} />;
}

export function Pills<T extends string | number>({
  options,
  value,
  onChange,
  vertical,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  vertical?: boolean;
  label: string;
}) {
  return (
    <div className={`pills ${vertical ? 'vertical' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} aria-pressed={o.value === value} onClick={() => onChange(o.value)} data-noscan>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      className="toggle"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      data-noscan
    />
  );
}

export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  icon,
  dot,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: IconName;
  dot?: string;
}) {
  return (
    <div className="list-item">
      {icon && <Icon name={icon} />}
      {dot && <span className={`dot ${dot}`} />}
      <div className="grow">
        <div className="body" style={{ fontWeight: 600 }}>
          {label}
        </div>
        {hint && <div className="label">{hint}</div>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

export function Stat({ value, label, sub, accent }: { value: ReactNode; label: string; sub?: string; accent?: boolean }) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className={`big-num num ${accent ? 'orange' : ''}`}>{value}</div>
      <div className="label">{label}</div>
      {sub && <div className="label" style={{ opacity: 0.85 }}>{sub}</div>}
    </div>
  );
}

export function Frame({ children, on = true }: { children: ReactNode; on?: boolean }) {
  return (
    <div className="frame">
      {on && (
        <>
          <span className="corner tl" />
          <span className="corner tr" />
          <span className="corner bl" />
          <span className="corner br" />
        </>
      )}
      {children}
    </div>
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
    <div className="modal-back" onClick={onClose}>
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

/** Concentric arcs behind the call button: the signal going out. */
export function Rings() {
  return (
    <svg className="rings" viewBox="0 0 400 400" aria-hidden="true">
      {[120, 150, 180].map((r, i) => (
        <circle key={r} cx="200" cy="200" r={r} fill="none" stroke="rgba(253,167,63,0.35)" strokeWidth="1" strokeDasharray={i === 1 ? '2 8' : undefined} />
      ))}
      <path d="M40 330 Q200 250 360 330" fill="none" stroke="rgba(255,255,255,0.12)" />
    </svg>
  );
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '–';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  return `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}`;
}

export function formatPct(x: number | null | undefined): string {
  if (x === null || x === undefined) return '–';
  return `${Math.round(x * 100)}%`;
}

export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
