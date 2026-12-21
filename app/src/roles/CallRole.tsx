/**
 * Bedside call, for people with quadriplegia, ALS/MND or other conditions that leave little
 * movement and maybe no voice. Design rules:
 * - One switch press must be enough to call for help. Nothing else is required.
 * - The person always sees (and hears) what happened: sent, seen by whom, who is coming.
 * - A switch can never open settings; those are for the caregiver, by touch.
 * - The light says it without words: ember = ready, sweeping beam = calling, a bright room = coming.
 * - After a quiet minute the screen goes almost dark, so it can stay on all night. The first press
 *   still calls for help: resting changes the light, never the behaviour.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app-context';
import { NEEDS, needDef } from '../core/catalog';
import type { AlertRecord } from '../core/types';
import { labelFor, t } from '../i18n';
import { speak } from '../platform/device';
import { chime } from '../platform/sound';
import { Icon } from '../ui/icons';
import { Avatar, IconButton, LinkStatus, Ring, StepStrip, TopBar, clockText, useTick } from '../ui/kit';
import { Lens, useScene } from '../ui/SceneView';
import { scene } from '../ui/scene';
import { useSwitchInput } from '../ui/useSwitchInput';
import { cannotSend, smsAvailable } from '../platform/device';

const SHOW_AFTER_ACK_MS = 90_000;
const REST_AFTER_MS = 60_000;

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

  const restingRef = useRef(false);

  const pick = (chosen: string) => {
    scene.kick();
    // At rest the choices are invisible, so a press can only mean one thing.
    const id = restingRef.current ? 'call' : chosen;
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

  // Rest after a quiet minute. Any key, touch or pointer movement brings the light back.
  const lastActivity = useRef(Date.now());
  useEffect(() => {
    const wake = () => (lastActivity.current = Date.now());
    const events = ['keydown', 'pointerdown', 'pointermove'] as const;
    events.forEach((e) => window.addEventListener(e, wake));
    return () => events.forEach((e) => window.removeEventListener(e, wake));
  }, []);
  const resting = !showActive && !countdown && (shot === 'rest' || now - lastActivity.current > REST_AFTER_MS);

  restingRef.current = resting;

  const acked = showActive && active?.status === 'acked';
  useScene(
    acked
      ? { flood: 1, glow: 1.1, spin: 0.25 }
      : showActive
        ? { glow: 1.05, sweep: 1, spin: 1.9 }
        : resting
          ? { glow: 0.3, dim: 0.72, spin: 0.05 }
          : { glow: 0.86, spin: 0.16 },
  );

  const online = hub?.caregiversOnline() ?? [];
  const focusCls = (id: string) => (input.focused === id && mode !== 'touch' && !resting ? 'scan-focus' : '');
  const clickable = mode === 'touch' || mode === 'step' || mode === 'dwell';
  const onClick = (id: string) => (clickable ? () => pick(id) : undefined);

  if (showActive && active) return <ActiveCall record={active} now={now} focused={input.focused} mode={mode} onPick={pick} carers={online.map((d) => d.from)} />;

  return (
    <main className={`shell ${resting ? 'resting' : ''}`} aria-label={t('role.call.short')}>
      <div className="fades">
        <TopBar
          title={settings.deviceName || t('call.eyebrow')}
          status={<LinkStatus state={link} demo={demo} blocked={cannotSend(settings.server)} smsReady={settings.smsNumbers.length > 0 && smsAvailable()} />}
          right={<IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />}
        />
      </div>

      {countdown ? (
        <section className="stack center" role="alert" style={{ flex: 1, justifyContent: 'center', gap: 26 }}>
          <Lens className="call-lens">
            <span className="huge-num num">{Math.max(0, Math.ceil((countdown.until - now) / 1000))}</span>
          </Lens>
          <p className="title">{t('call.confirm', { n: Math.max(0, Math.ceil((countdown.until - now) / 1000)) })}</p>
        </section>
      ) : (
        <div className="cols mid">
          <section className="stack center" style={{ gap: 20 }}>
            <button className={`call-target ${focusCls('call')}`} data-scan-id="call" onClick={onClick('call')} aria-label={t('call.button')}>
              <Lens className="call-lens">
                <Ring progress={Math.max(input.holdProgress, input.focused === 'call' ? input.dwellProgress : 0)} />
                <Icon name="bell" />
              </Lens>
              <span className="fades stack center" style={{ gap: 8 }}>
                <span className="call-title">{t('call.button')}</span>
                <span className="label" style={{ fontSize: '1.05rem' }}>
                  {t(`call.hint.${mode}`)}
                </span>
              </span>
            </button>
            <div className="row fades" style={{ minHeight: 46 }}>
              {online.length > 0 && (
                <span className="avatars">
                  {online.slice(0, 4).map((d) => (
                    <Avatar key={d.deviceId} name={d.from} />
                  ))}
                </span>
              )}
              <span className="label">{online.length ? t('call.willReach', { names: joinNames(online.map((d) => d.from)) }) : t('call.noCaregivers')}</span>
            </div>
          </section>

          {showNeeds ? (
            <section className="needs fades" aria-label={t('call.needs')}>
              {needs.map((n) => (
                <button key={n.code} className={`tile ${n.urgency === 'urgent' ? 'urgent' : ''} ${focusCls(n.code)}`} data-scan-id={n.code} onClick={onClick(n.code)}>
                  <Icon name={n.icon} />
                  <span>{t(`need.${n.code}`)}</span>
                  {input.focused === n.code && input.dwellProgress > 0 && (
                    <span style={{ position: 'absolute', left: 14, right: 14, bottom: 6, height: 4, borderRadius: 2, background: 'var(--white)', transformOrigin: 'left', transform: `scaleX(${input.dwellProgress})` }} />
                  )}
                </button>
              ))}
            </section>
          ) : (
            input.lastKey && (
              <span className="label center fades" style={{ alignSelf: 'center' }}>
                {t('setup.switchWorks', { key: input.lastKey })}
              </span>
            )
          )}
        </div>
      )}
      {resting && (
        <div className="rest-clock num" aria-hidden="true">
          {new Date(now).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/ .*/, '')}
        </div>
      )}
    </main>
  );
}

function displayName(by: string | undefined): string {
  if (!by || by === 'phone' || by === 'someone') return t('call.someone');
  return by;
}

function joinNames(names: string[]): string {
  const unique = [...new Set(names)];
  return unique.length > 2 ? `${unique.slice(0, 2).join(', ')} +${unique.length - 2}` : unique.join(' + ');
}

/**
 * The person has called. One headline, one clock, one strip. When someone answers, the whole
 * screen fills with light: that is the message, even for someone who cannot read it.
 */
function ActiveCall({
  record,
  now,
  focused,
  mode,
  onPick,
  carers,
}: {
  record: AlertRecord;
  now: number;
  focused: string | null;
  mode: string;
  onPick: (id: string) => void;
  carers: string[];
}) {
  const acked = record.status === 'acked';
  const seen = record.deliveredTo.length > 0;
  const step = acked ? 3 : seen ? 2 : record.status === 'sent' ? 1 : 0;
  const elapsed = (acked && record.ackAt ? record.ackAt : now) - record.raisedAt;
  const failed = !acked && (record.status === 'failed' || !!record.error);
  const focusCls = (id: string) => (focused === id && mode !== 'touch' ? 'scan-focus' : '');
  // In direct and scan modes the whole screen is the switch, so these buttons are left to a
  // caregiver's finger.
  const noscan = mode === 'direct' || mode === 'scan' ? { 'data-noscan': true } : {};
  const headline = acked
    ? t('call.coming', { name: displayName(record.ackBy) })
    : failed
      ? t('call.failed')
      : seen
        ? t('call.delivered', { name: record.deliveredTo[0] })
        : t('call.sendingTo', { names: carers.length ? joinNames(carers) : t('call.someone') });
  const detail = acked
    ? t('call.answeredIn', { time: clockText(elapsed) })
    : record.passedBy?.length
      ? t('call.passed', { name: record.passedBy[record.passedBy.length - 1] })
      : record.steps > 1
        ? t('call.escalating')
        : t('call.waiting');

  return (
    <main className={`full ${acked ? 'on-light' : ''}`} aria-live="assertive">
      <div className="row spread">
        <span className="eyebrow">{labelFor(record.event)}</span>
        {!acked && <span className="title num">{clockText(elapsed)}</span>}
      </div>
      <Lens className="call-lens" style={{ margin: '3vh auto 0', width: 'min(54vw, 32vh, 340px)' }}>
        <Icon name={acked ? 'check' : 'bell'} />
      </Lens>
      <div className="push stack" style={{ gap: 26 }}>
        <div className="stack">
          <h1 className="mega" style={acked ? undefined : { fontSize: 'clamp(2.7rem, 13vw, 4.6rem)' }}>
            {headline}
          </h1>
          <p className="subtitle" style={{ fontWeight: 500 }}>
            {detail}
          </p>
        </div>
        <StepStrip step={step} />
        {acked ? (
          <button className={`btn dark xl block ${focusCls('ok')}`} data-scan-id="ok" onClick={() => onPick('ok')} {...noscan}>
            <Icon name="check" /> {t('call.ok')}
          </button>
        ) : (
          <div className="grid-2">
            <button className={`btn primary xl ${focusCls('again')}`} data-scan-id="again" onClick={() => onPick('again')} {...noscan}>
              {t('call.again')}
            </button>
            <button className={`btn xl ${focusCls('cancel')}`} data-scan-id="cancel" onClick={() => onPick('cancel')} {...noscan}>
              {t('call.cancel')}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
