/**
 * Bedside call, for people with quadriplegia, ALS/MND or other conditions that leave little
 * movement and maybe no voice. Design rules:
 * - One switch press must be enough to call for help. Nothing else is required.
 * - The person always sees (and hears) what happened: sent, seen by whom, who is coming.
 * - A switch can never open settings; those are for the caregiver, by touch.
 * - Big targets, high contrast, readable from a pillow at arm's length in a dark room.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app-context';
import { NEEDS, needDef } from '../core/catalog';
import type { AlertRecord } from '../core/types';
import { labelFor, t } from '../i18n';
import { speak } from '../platform/device';
import { chime } from '../platform/sound';
import { Icon } from '../ui/icons';
import { IconButton, LinkStatus, Rings, Ring, StepStrip, TopBar, clockText, useTick } from '../ui/kit';
import { useSwitchInput } from '../ui/useSwitchInput';
import { smsAvailable } from '../platform/device';

const SHOW_AFTER_ACK_MS = 90_000;

export function CallRole() {
  const { settings, hub, link, demo, go, shot } = useApp();
  const now = useTick(500);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<{ code: string; until: number } | null>(null);
  const firstPressAt = useRef<number | null>(null);
  const spokenFor = useRef<string | null>(null);
  const mode = settings.input.mode;

  const active: AlertRecord | null = (activeId && hub?.records.get(activeId)) || null;
  const showActive =
    !!active &&
    active.status !== 'cancelled' &&
    active.status !== 'resolved' &&
    !(active.status === 'acked' && active.ackAt && now - active.ackAt > SHOW_AFTER_ACK_MS);

  const needs = useMemo(() => NEEDS.filter((n) => settings.needs.includes(n.code)), [settings.needs]);
  const showNeeds = mode !== 'direct';

  const items = showActive
    ? active!.status === 'acked'
      ? ['ok']
      : mode === 'direct'
        ? ['again']
        : ['again', 'cancel']
    : showNeeds
      ? ['call', ...needs.map((n) => n.code)]
      : ['call'];

  const raise = (code: string) => {
    if (!hub) return;
    const def = needDef(code);
    const r = hub.raise({
      kind: code === 'call' ? 'call' : 'need',
      code: code === 'call' ? 'help' : code,
      urgency: code === 'call' ? 'urgent' : (def?.urgency ?? 'normal'),
      inputMs: firstPressAt.current ? Date.now() - firstPressAt.current : undefined,
    });
    firstPressAt.current = null;
    setActiveId(r.event.id);
    chime('sent');
  };

  const pick = (id: string) => {
    if (countdown) {
      setCountdown(null); // a press during the countdown stops it
      return;
    }
    if (id === 'again' && active) {
      hub?.repeat(active.event.id);
      chime('sent');
      return;
    }
    if (id === 'cancel' && active) {
      hub?.cancel(active.event.id);
      setActiveId(null);
      return;
    }
    if (id === 'ok') {
      if (active) hub?.resolve(active.event.id);
      setActiveId(null);
      return;
    }
    if (settings.input.confirmSec > 0) {
      setCountdown({ code: id, until: Date.now() + settings.input.confirmSec * 1000 });
      return;
    }
    raise(id);
  };

  useEffect(() => {
    if (countdown && now >= countdown.until) {
      raise(countdown.code);
      setCountdown(null);
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const input = useSwitchInput({
    mode,
    items,
    onPick: pick,
    onFirstPress: () => (firstPressAt.current ??= Date.now()),
    scanMs: settings.input.scanMs,
    dwellMs: settings.input.dwellMs,
    debounceMs: settings.input.debounceMs,
    holdMs: settings.input.holdMs,
  });

  // Announce "Anita is coming" once, by voice and chime: the person may not be looking.
  useEffect(() => {
    if (active?.status === 'acked' && spokenFor.current !== active.event.id) {
      spokenFor.current = active.event.id;
      chime('coming');
      if (settings.a11y.speech) void speak(t('call.comingSpeak', { name: displayName(active.ackBy) }), settings.language);
    }
  }, [active?.status, active?.event.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Screenshot states: ?demo=call&state=sent|coming
  useEffect(() => {
    if (!hub || !shot) return;
    if (shot === 'sent' || shot === 'coming') {
      const h = setTimeout(() => raise('call'), 300);
      return () => clearTimeout(h);
    }
  }, [hub, shot]); // eslint-disable-line react-hooks/exhaustive-deps

  const online = hub?.caregiversOnline() ?? [];
  const focusCls = (id: string) => (input.focused === id && mode !== 'touch' ? 'scan-focus' : '');
  const clickable = mode === 'touch' || mode === 'step' || mode === 'dwell';
  const onClick = (id: string) => (clickable ? () => pick(id) : undefined);

  return (
    <main className="shell" aria-label={t('role.call.short')}>
      <TopBar
        eyebrow={t('call.eyebrow')}
        right={
          <>
            <IconButton icon="chart" label={t('common.metrics')} onClick={() => go('metrics')} />
            <IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />
          </>
        }
      />
      <div className="row spread wrap">
        <LinkStatus state={link} demo={demo} smsReady={settings.smsNumbers.length > 0 && smsAvailable()} />
        <span className="label">
          {online.length ? t('call.caregiversOnline', { n: online.length }) : t('call.noCaregivers')}
        </span>
      </div>

      {countdown && (
        <div className="card xl" role="alert" style={{ textAlign: 'center' }}>
          <div className="huge-num num orange">{Math.max(0, Math.ceil((countdown.until - now) / 1000))}</div>
          <p className="subtitle">{t('call.confirm', { n: Math.max(0, Math.ceil((countdown.until - now) / 1000)) })}</p>
        </div>
      )}

      {!showActive && !countdown && (
        <>
          <div className="call-wrap">
            <Rings />
            <button
              className={`call-btn ${settings.a11y.reduceMotion ? '' : 'pulse'} ${focusCls('call')}`}
              data-scan-id="call"
              onClick={onClick('call')}
              aria-label={t('call.button')}
            >
              <Ring progress={Math.max(input.holdProgress, input.focused === 'call' ? input.dwellProgress : 0)} />
              <Icon name="bell" />
              <span>{t('call.button')}</span>
              <small>{t(`call.hint.${mode}`)}</small>
            </button>
          </div>

          {showNeeds && (
            <section className="stack" aria-label={t('call.needs')}>
              <span className="eyebrow">{t('call.needs')}</span>
              <div className="needs">
                {needs.map((n) => (
                  <button
                    key={n.code}
                    className={`need ${n.urgency === 'urgent' ? 'urgent' : ''} ${focusCls(n.code)}`}
                    data-scan-id={n.code}
                    onClick={onClick(n.code)}
                    style={{ position: 'relative' }}
                  >
                    <Ring progress={input.focused === n.code ? input.dwellProgress : 0} />
                    <Icon name={n.icon} />
                    <span>{t(`need.${n.code}`)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {mode === 'direct' && (
            <div className="card tight row spread">
              <span className="label">{t('call.hint.direct')}</span>
              {input.lastKey && <span className="badge">{input.lastKey}</span>}
            </div>
          )}
        </>
      )}

      {showActive && active && <ActiveCall record={active} now={now} focused={input.focused} mode={mode} onPick={pick} />}
    </main>
  );
}

function displayName(by: string | undefined): string {
  if (!by || by === 'phone' || by === 'someone') return t('call.someone');
  return by;
}

function ActiveCall({
  record,
  now,
  focused,
  mode,
  onPick,
}: {
  record: AlertRecord;
  now: number;
  focused: string | null;
  mode: string;
  onPick: (id: string) => void;
}) {
  const acked = record.status === 'acked';
  const seen = record.deliveredTo.length > 0;
  const step = acked ? 3 : seen ? 2 : record.status === 'sent' ? 1 : 0;
  const elapsed = (acked && record.ackAt ? record.ackAt : now) - record.raisedAt;
  const what = labelFor(record.event);
  const focusCls = (id: string) => (focused === id && mode !== 'touch' ? 'scan-focus' : '');
  // Switch presses never reach these buttons in direct/scan mode (the whole screen is the switch);
  // the onClick is for a caregiver using touch.
  const noscan = mode === 'direct' || mode === 'scan' ? { 'data-noscan': true } : {};

  return (
    <section className="stack" style={{ gap: 18 }} aria-live="assertive">
      <div className={`card xl stack ${acked ? '' : ''}`} style={{ gap: 18, borderColor: acked ? 'var(--orange)' : undefined }}>
        <div className="card-row">
          <div className="stack" style={{ gap: 6 }}>
            <span className="label">{what}</span>
            <h1 className="display">
              {acked
                ? t('call.coming', { name: displayName(record.ackBy) })
                : seen
                  ? t('call.delivered', { name: record.deliveredTo[0] })
                  : t('call.sending')}
            </h1>
          </div>
          {acked ? (
            <span className="orange" style={{ display: 'grid', placeItems: 'center' }}>
              <Icon name="check" className="icon" />
            </span>
          ) : null}
        </div>

        <StepStrip step={step} />
        <div className="legend">
          <span>
            <span className={`dot ${step >= 1 ? '' : 'info'}`} />
            {t('call.step.sent')}
          </span>
          <span>
            <span className={`dot ${step >= 2 ? '' : 'info'}`} />
            {t('call.step.seen')}
          </span>
          <span>
            <span className={`dot ${step >= 3 ? 'orange' : 'info'}`} />
            {t('call.step.coming')}
          </span>
        </div>

        <div className="card-row" style={{ alignItems: 'flex-end' }}>
          <div className="huge-num num">{clockText(elapsed)}</div>
          <div className="label" style={{ textAlign: 'right', maxWidth: '55%' }}>
            {acked
              ? ''
              : record.status === 'failed' || record.error
                ? t('call.failed')
                : record.steps > 1
                  ? t('call.escalating')
                  : t('call.waiting')}
          </div>
        </div>
      </div>

      {acked ? (
        <button className={`btn light xl block ${focusCls('ok')}`} data-scan-id="ok" onClick={() => onPick('ok')} {...noscan}>
          <Icon name="check" /> {t('call.ok')}
        </button>
      ) : (
        <div className="grid-2">
          <button className={`btn primary xl ${focusCls('again')}`} data-scan-id="again" onClick={() => onPick('again')} {...noscan}>
            <Icon name="bell" /> {t('call.again')}
          </button>
          <button className={`btn xl ${focusCls('cancel')}`} data-scan-id="cancel" onClick={() => onPick('cancel')} {...noscan}>
            {t('call.cancel')}
          </button>
        </div>
      )}
    </section>
  );
}
