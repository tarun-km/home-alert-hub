/**
 * Sound awareness, for deaf and hard-of-hearing people. Design rules:
 * - Nothing depends on hearing: every alert is colour, shape, words, vibration and (optionally) the torch.
 * - Each sound has its own colour and its own vibration rhythm, so it can be told apart by touch.
 * - Flashing stays at 2 changes per second (under the 3 per second seizure limit), or is steady
 *   when "reduce motion" is on.
 * - The person teaches sounds that are unique to their home (doorbell, a machine) with 3-5 examples.
 * - "Wrong?" marks feed the per-sound accuracy metric, so tuning is based on evidence.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app-context';
import { SOUNDS, soundDef } from '../core/catalog';
import { soundPrecision } from '../core/metrics';
import { newDeviceId } from '../core/ids';
import type { CustomSound } from '../core/types';
import { SoundEngine, embedExample, exampleAgreement, type Detection } from '../audio/detectors';
import { openMic, recordClip, type MicSession } from '../audio/listener';
import { concat, tone, noise } from '../audio/dsp';
import { startDemoFeed } from '../demo';
import { ago, t } from '../i18n';
import { keepAwake, rearmWakeLockOnVisible, stopVibration, torchBlink, vibrate } from '../platform/device';
import { Icon, type IconName } from '../ui/icons';
import { Frame, IconButton, LinkStatus, Modal, Pills, Strip, Toggle, TopBar, useTick } from '../ui/kit';

const STRIP = 48;

interface Shown {
  code: string;
  label: string;
  icon: IconName;
  tone: string;
  urgent: boolean;
  at: number;
  count?: number;
}

function describe(d: Detection, custom: CustomSound[]): Shown {
  if (d.code.startsWith('custom:')) {
    const c = custom.find((x) => 'custom:' + x.id === d.code);
    return { code: d.code, label: c?.name ?? t('sound.custom'), icon: 'ear', tone: c?.urgent ? 'alarm' : 'door', urgent: !!c?.urgent, at: Date.now() };
  }
  const def = soundDef(d.code)!;
  return { code: d.code, label: t(`sound.${d.code}`), icon: def.icon, tone: def.tone, urgent: def.urgency === 'urgent', at: Date.now(), count: d.count };
}

const dbToLevel = (db: number) => Math.max(0, Math.min(1, (db + 70) / 60));
const levelWord = (v: number) => (v < 0.35 ? t('sound.quiet') : v < 0.65 ? t('sound.medium') : t('sound.loud'));

export function SoundRole() {
  const app = useApp();
  const { settings, update, hub, link, demo, go, soundEvents, addSoundEvent, markSoundEvent, shot } = app;
  const now = useTick(1000);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array(STRIP).fill(0));
  const [marks, setMarks] = useState<number[]>([]);
  const [takeover, setTakeover] = useState<Shown | null>(null);
  const [banner, setBanner] = useState<Shown | null>(null);
  const [whistles, setWhistles] = useState(0);
  const [teach, setTeach] = useState(false);
  const engine = useRef<SoundEngine | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const shotRef = useRef(shot);

  const onDetections = (dets: Detection[]) => {
    for (const d of dets) {
      const s = settingsRef.current;
      const shown = describe(d, s.customSounds);
      addSoundEvent({ at: Date.now(), code: d.code, label: shown.label, score: d.score });
      setMarks((m) => [...m, STRIP - 1]);
      if (d.code === 'cooker-whistle') {
        setWhistles(d.count ?? 0);
        if ((d.count ?? 0) >= s.sounds.cookerTarget) shown.urgent = true;
      }
      const def = soundDef(d.code);
      if (s.a11y.haptics) vibrate(def?.vibration ?? [400, 150, 400]);
      if (s.a11y.torch) torchBlink(shown.urgent ? 6 : 3);
      // Screenshot state "feed" keeps the main screen visible and shows events as banners.
      if ((shown.urgent || def?.urgency === 'normal' || d.code.startsWith('custom:')) && shotRef.current !== 'feed') setTakeover(shown);
      else {
        setBanner(shown);
        setTimeout(() => setBanner((b) => (b === shown ? null : b)), 8000);
      }
      // Tell the family about urgent sounds (smoke alarm, a taught urgent sound).
      const custom = s.customSounds.find((c) => 'custom:' + c.id === d.code);
      if (hub && ((shown.urgent && s.sounds.relayUrgent && d.code !== 'cooker-whistle') || custom?.relay)) {
        hub.raise({ kind: 'sound', code: d.code.startsWith('custom:') ? 'custom' : d.code, urgency: shown.urgent ? 'urgent' : 'normal', label: shown.label });
      }
    }
  };

  // Start / stop listening.
  useEffect(() => {
    if (!listening) return;
    let session: MicSession | null = null;
    let stopFeed: (() => void) | null = null;
    let cancelled = false;
    const agg = { n: 0, max: 0 };
    const handleFrame = (frame: Float32Array, t0: number) => {
      const e = engine.current;
      if (!e) return;
      const dets = e.process(frame, t0);
      // One strip segment per 3 frames (about 0.13 s), so the strip shows the last ~6 seconds.
      agg.max = Math.max(agg.max, dbToLevel(e.level));
      if (++agg.n >= 3) {
        const v = agg.max;
        agg.n = 0;
        agg.max = 0;
        setLevels((l) => [...l.slice(1), v]);
        setMarks((m) => m.map((x) => x - 1).filter((x) => x >= 0));
      }
      if (dets.length) onDetections(dets);
    };
    const s = settingsRef.current;
    const make = (sampleRate: number) =>
      new SoundEngine({ sampleRate, enabled: s.sounds.enabled, sensitivity: s.sounds.sensitivity, custom: s.customSounds });
    if (demo) {
      engine.current = make(48000);
      stopFeed = startDemoFeed(48000, handleFrame);
    } else {
      openMic(handleFrame)
        .then((m) => {
          if (cancelled) return m.stop();
          session = m;
          engine.current = make(m.sampleRate);
          setMicError(false);
        })
        .catch(() => {
          setMicError(true);
          setListening(false);
        });
    }
    void keepAwake(true);
    const offWake = rearmWakeLockOnVisible(() => true);
    return () => {
      cancelled = true;
      session?.stop();
      stopFeed?.();
      offWake();
      void keepAwake(false);
      engine.current = null;
    };
  }, [listening, demo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the engine in step with settings.
  useEffect(() => {
    engine.current?.update({ enabled: settings.sounds.enabled, sensitivity: settings.sounds.sensitivity, custom: settings.customSounds });
  }, [settings.sounds, settings.customSounds]);

  // Start listening on open in demo, and for screenshots.
  useEffect(() => {
    if (demo) setListening(true);
    if (shot === 'event') setTimeout(() => setTakeover({ code: 'cooker-whistle', label: t('sound.cooker-whistle'), icon: 'cooker', tone: 'kitchen', urgent: false, at: Date.now(), count: 2 }), 600);
  }, [demo, shot]);

  const last = soundEvents[soundEvents.length - 1];
  const precision = useMemo(() => soundPrecision(soundEvents), [soundEvents]);
  const recent = [...soundEvents].reverse().slice(0, 6);

  const setSens = (v: number) => update((s) => ({ ...s, sounds: { ...s.sounds, sensitivity: v } }));
  const toggleSound = (code: string, on: boolean) => update((s) => ({ ...s, sounds: { ...s.sounds, enabled: { ...s.sounds.enabled, [code]: on } } }));

  const dismiss = () => {
    setTakeover(null);
    stopVibration();
  };

  return (
    <main className="shell" aria-label={t('role.sound.short')}>
      <TopBar
        eyebrow={t('sound.eyebrow')}
        right={
          <>
            <IconButton icon="chart" label={t('common.metrics')} onClick={() => go('metrics')} />
            <IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />
          </>
        }
      />
      <div className="row spread wrap">
        <span className={`status ${listening ? 'live' : ''}`}>
          <span className={`dot ${listening ? 'orange' : 'info'}`} />
          {listening ? t('sound.listening') : t('sound.paused')}
          {demo ? ` · ${t('common.demo')}` : ''}
        </span>
        {settings.topic && !demo && <LinkStatus state={link} demo={demo} />}
      </div>

      {micError && (
        <div className="card tight" role="alert" style={{ borderColor: 'var(--alarm)' }}>
          {t('sound.micDenied')}
        </div>
      )}

      {banner && (
        <div className="card tight row" role="status" style={{ borderColor: 'var(--orange-soft)' }}>
          <Icon name={banner.icon} />
          <strong className="grow">{banner.label}</strong>
          <span className="label">{ago(banner.at, now)}</span>
        </div>
      )}

      {/* The live card: a direct re-reading of the "Score / Clutch" telemetry card. */}
      <Frame on={listening}>
        <section className="card xl stack" style={{ gap: 18 }} aria-label={t('sound.level')}>
          <div className="card-row">
            <div>
              <div className="title">{last && now - last.at < 120_000 ? last.label : t('sound.quiet')}</div>
              <div className="label">{last ? `${t('sound.last')} · ${ago(last.at, now)}` : t('sound.none')}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="title">{levelWord(levels[levels.length - 1])}</div>
              <div className="label">{t('sound.level')}</div>
            </div>
          </div>
          <Strip levels={levels} marks={marks} label={t('sound.level')} />
          <div className="legend">
            <span>
              <span className="dot orange" />
              {t('sound.history')}
            </span>
            <span>
              <span className="dot" />
              {t('sound.level')}
            </span>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <button className={`btn ${listening ? '' : 'primary'} block`} onClick={() => setListening((x) => !x)}>
              <Icon name={listening ? 'pause' : 'mic'} />
              {listening ? t('sound.stop') : t('sound.start')}
            </button>
            <IconButton icon="plus" label={t('sound.teach')} onClick={() => setTeach(true)} />
          </div>
        </section>
      </Frame>

      {settings.sounds.enabled['cooker-whistle'] !== false && (
        <section className="card stack" aria-label={t('sound.whistles')}>
          <div className="card-row" style={{ alignItems: 'flex-end' }}>
            <div className="stack" style={{ gap: 4 }}>
              <span className="label">{t('sound.cooker-whistle')}</span>
              <div className="huge-num num">
                {whistles}
                <span className="muted" style={{ fontSize: '0.45em' }}>
                  {' '}
                  / {settings.sounds.cookerTarget}
                </span>
              </div>
              <span className="label">{whistles >= settings.sounds.cookerTarget ? t('sound.whistleDone') : t('sound.whistles')}</span>
            </div>
            <div className="stack" style={{ alignItems: 'flex-end' }}>
              <span className="label">{t('sound.whistleTarget')}</span>
              <div className="row">
                <IconButton
                  icon="minus"
                  label="-"
                  onClick={() => update((s) => ({ ...s, sounds: { ...s.sounds, cookerTarget: Math.max(1, s.sounds.cookerTarget - 1) } }))}
                />
                <IconButton
                  icon="plus"
                  label="+"
                  onClick={() => update((s) => ({ ...s, sounds: { ...s.sounds, cookerTarget: Math.min(12, s.sounds.cookerTarget + 1) } }))}
                />
              </div>
              <button
                className="chip"
                onClick={() => {
                  engine.current?.resetWhistles();
                  setWhistles(0);
                }}
              >
                {t('sound.reset')}
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="card stack">
        <span className="eyebrow">{t('sound.library')}</span>
        <div className="row spread wrap">
          <span className="label">{t('sound.sensitivity')}</span>
          <Pills
            label={t('sound.sensitivity')}
            value={settings.sounds.sensitivity}
            onChange={setSens}
            options={[
              { value: 0.7, label: t('sound.sens.low') },
              { value: 1, label: t('sound.sens.mid') },
              { value: 1.6, label: t('sound.sens.high') },
            ]}
          />
        </div>
        <div className="list">
          {SOUNDS.map((s) => {
            const p = precision.find((x) => x.code === s.code);
            return (
              <div className="list-item" key={s.code}>
                <span className={`dot ${s.tone}`} />
                <Icon name={s.icon} />
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>
                    {t(`sound.${s.code}`)} {s.beta && <span className="badge">{t('sound.beta')}</span>}
                  </div>
                  {p && p.precision !== null && <div className="label">{t('sound.precision', { n: Math.round(p.precision * 100) })}</div>}
                </div>
                <Toggle checked={settings.sounds.enabled[s.code] !== false} onChange={(v) => toggleSound(s.code, v)} label={t(`sound.${s.code}`)} />
              </div>
            );
          })}
          {settings.customSounds.map((c) => (
            <div className="list-item" key={c.id}>
              <span className={`dot ${c.urgent ? 'alarm' : 'door'}`} />
              <Icon name="ear" />
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{c.name}</div>
                <div className="label">
                  {t('sound.custom')} · {c.embeddings.length}×
                </div>
              </div>
              <button
                className="chip"
                onClick={() => update((s) => ({ ...s, customSounds: s.customSounds.filter((x) => x.id !== c.id) }))}
                aria-label={`${t('common.cancel')} ${c.name}`}
              >
                <Icon name="x" />
              </button>
            </div>
          ))}
        </div>
        <button className="btn block" onClick={() => setTeach(true)}>
          <Icon name="plus" /> {t('sound.teach')}
        </button>
      </section>

      {recent.length > 0 && (
        <section className="card stack" aria-label={t('sound.history')}>
          <span className="eyebrow">{t('sound.history')}</span>
          <div className="list">
            {recent.map((e) => (
              <div className="list-item" key={e.at}>
                <span className={`dot ${soundDef(e.code)?.tone ?? 'door'}`} />
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{e.label}</div>
                  <div className="label">{ago(e.at, now)}</div>
                </div>
                <button className="chip" aria-pressed={!!e.falseAlarm} onClick={() => markSoundEvent(e.at, !e.falseAlarm)}>
                  {e.falseAlarm ? t('sound.markedWrong') : t('sound.falseAlarm')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {takeover && (
        <div
          className={`takeover tone-${takeover.tone} ${takeover.urgent && !settings.a11y.reduceMotion ? 'flash' : ''}`}
          role="alertdialog"
          aria-label={takeover.label}
          onClick={dismiss}
        >
          <span className="eyebrow">{t('sound.eyebrow')}</span>
          <div className="stack" style={{ gap: 16 }}>
            <span className="takeover-icon">
              <Icon name={takeover.icon} />
            </span>
            <h1 className="display" style={{ fontSize: '3.4rem' }}>
              {takeover.label}
            </h1>
            {takeover.code === 'cooker-whistle' && (
              <p className="title num">
                {takeover.count} / {settings.sounds.cookerTarget} {t('sound.whistles')}
                {(takeover.count ?? 0) >= settings.sounds.cookerTarget ? ` · ${t('sound.whistleDone')}` : ''}
              </p>
            )}
            <p className="label" style={{ fontSize: '1.1rem' }}>
              {ago(takeover.at, now)}
            </p>
          </div>
          <button className="btn dark xl block" onClick={dismiss}>
            <Icon name="check" /> {t('sound.gotIt')}
          </button>
        </div>
      )}

      {teach && (
        <TeachSound
          demo={demo}
          onClose={() => setTeach(false)}
          onSave={(c) => {
            update((s) => ({ ...s, customSounds: [...s.customSounds, c] }));
            setTeach(false);
          }}
        />
      )}
    </main>
  );
}

/** Teach a sound with 3-5 examples. Checks each example is loud enough and that they agree. */
export function TeachSound({
  onClose,
  onSave,
  demo,
  defaultName = '',
  urgentDefault = false,
}: {
  onClose: () => void;
  onSave: (c: CustomSound) => void;
  demo: boolean;
  defaultName?: string;
  urgentDefault?: boolean;
}) {
  const [name, setName] = useState(defaultName);
  const [examples, setExamples] = useState<number[][]>([]);
  const [recording, setRecording] = useState(false);
  const [level, setLevel] = useState(0);
  const [message, setMessage] = useState('');
  const [urgent, setUrgent] = useState(urgentDefault);
  const [relay, setRelay] = useState(urgentDefault);
  const total = 5;
  const agreement = examples.length >= 2 ? exampleAgreement(examples) : null;

  const record = async () => {
    setRecording(true);
    setMessage('');
    try {
      let samples: Float32Array;
      let sampleRate: number;
      if (demo) {
        // Demo: a synthetic two-tone chime with slight variation.
        sampleRate = 48000;
        const v = 0.3 + Math.random() * 0.2;
        samples = concat(noise(0.4, sampleRate, 0.003), tone(660, 0.6, sampleRate, v), tone(520, 0.6, sampleRate, v), noise(0.6, sampleRate, 0.003));
        await new Promise((r) => setTimeout(r, 1200));
      } else {
        ({ samples, sampleRate } = await recordClip(3, (db) => setLevel(dbToLevel(db))));
      }
      const ex = embedExample(samples, sampleRate);
      if (!ex) setMessage(t('teach.tooQuiet'));
      else {
        setExamples((list) => [...list, ex.embedding]);
        setMessage(t('teach.good'));
      }
    } catch {
      setMessage(t('sound.micDenied'));
    } finally {
      setRecording(false);
      setLevel(0);
    }
  };

  return (
    <Modal onClose={onClose} label={t('teach.title')}>
      <div className="stack" style={{ gap: 18 }}>
        <div className="card-row">
          <h2 className="title">{t('teach.title')}</h2>
          <IconButton icon="x" label={t('common.close')} onClick={onClose} />
        </div>
        <label className="field">
          <span className="label">{t('teach.name')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('teach.namePlaceholder')} />
        </label>
        <div className="card stack">
          <span className="subtitle">{t('teach.record', { n: Math.min(examples.length + 1, total), total })}</span>
          <span className="label">{recording ? t('teach.recording') : t('teach.recordHint')}</span>
          <Strip levels={Array.from({ length: 32 }, (_, i) => (i / 32 < level ? 1 : 0))} marks={examples.map((_, i) => i * 6)} />
          <div className="row">
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={`dot ${i < examples.length ? 'orange' : 'info'}`} style={{ width: 14, height: 14 }} />
            ))}
          </div>
          <button className="btn primary block" disabled={recording || examples.length >= total} onClick={() => void record()}>
            <Icon name="mic" /> {recording ? t('teach.recording') : t('teach.record', { n: examples.length + 1, total })}
          </button>
          {message && <span className="label" role="status">{message}</span>}
          {agreement !== null && (
            <span className="label">
              {t('teach.agreement', { n: Math.round(agreement * 100) })}
              {agreement < 0.85 ? ` ${t('teach.agreementLow')}` : ''}
            </span>
          )}
        </div>
        <div className="list">
          <div className="list-item">
            <div className="grow">{t('teach.urgent')}</div>
            <Toggle checked={urgent} onChange={setUrgent} label={t('teach.urgent')} />
          </div>
          <div className="list-item">
            <div className="grow">{t('teach.relay')}</div>
            <Toggle checked={relay} onChange={setRelay} label={t('teach.relay')} />
          </div>
        </div>
        <button
          className="btn light block xl"
          disabled={examples.length < 3 || !name.trim()}
          onClick={() => onSave({ id: newDeviceId(), name: name.trim(), embeddings: examples, urgent, relay })}
        >
          {t('teach.save')}
        </button>
      </div>
    </Modal>
  );
}
