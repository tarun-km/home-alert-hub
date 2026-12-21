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
import { Corners, IconButton, Modal, Pills, Strip, ToggleRow, TopBar, useTick } from '../ui/kit';
import { Lens, useScene } from '../ui/SceneView';
import { ORANGE, scene } from '../ui/scene';

const STRIP = 60;

/** Light colour per kind of sound: the same colours as the dots in the list. */
export const TONES: Record<string, [number, number, number]> = {
  alarm: [1, 0.353, 0.212],
  kitchen: [0.992, 0.655, 0.247],
  door: [0.612, 0.761, 1],
  info: [0.847, 0.824, 0.8],
};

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
  const { settings, update, hub, demo, go, soundEvents, addSoundEvent, markSoundEvent, shot } = app;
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
      scene.setLevel(Math.max(0, dbToLevel(e.level) - 0.3) * 1.4);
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
  const target = settings.sounds.cookerTarget;
  const cookerDone = whistles >= target;

  const setSens = (v: number) => update((s) => ({ ...s, sounds: { ...s.sounds, sensitivity: v } }));
  const toggleSound = (code: string, on: boolean) => update((s) => ({ ...s, sounds: { ...s.sounds, enabled: { ...s.sounds.enabled, [code]: on } } }));
  const setTarget = (d: number) => update((s) => ({ ...s, sounds: { ...s.sounds, cookerTarget: Math.min(12, Math.max(1, s.sounds.cookerTarget + d)) } }));
  const resetWhistles = () => {
    engine.current?.resetWhistles();
    setWhistles(0);
  };
  const dismiss = () => {
    setTakeover(null);
    stopVibration();
  };

  useScene(takeover ? { flood: 1, glow: 1.1, floodColor: TONES[takeover.tone] ?? ORANGE } : { glow: listening ? 0.78 : 0.2, spin: listening ? 0.2 : 0.03 });

  if (takeover) {
    const done = takeover.code === 'cooker-whistle' && (takeover.count ?? 0) >= target;
    return (
      <>
        <div className={`flash-layer ${takeover.urgent && !settings.a11y.reduceMotion ? 'on' : ''}`} />
        <div className="full on-light" role="alertdialog" aria-modal="true" aria-label={takeover.label} onClick={dismiss}>
          <div className="row spread">
            <span className="eyebrow">{t('sound.heard')}</span>
            <span className="subtitle">{ago(takeover.at, now)}</span>
          </div>
          <Lens className="call-lens" style={{ margin: '4vh auto 0', width: 'min(56vw, 34vh, 340px)' }}>
            <Icon name={takeover.icon} className="icon" />
          </Lens>
          <div className="push stack" style={{ gap: 26 }}>
            <h1 className="mega">{takeover.label}</h1>
            {takeover.code === 'cooker-whistle' && (
              <div className="stack">
                <span className="title num">{done ? t('sound.whistleDone') : t('sound.whistleOf', { n: takeover.count ?? 1, total: target })}</span>
                <span className="pips" aria-hidden="true">
                  {Array.from({ length: target }, (_, i) => (
                    <i key={i} className={i < (takeover.count ?? 0) ? 'on' : ''} />
                  ))}
                </span>
              </div>
            )}
            <button className="btn dark xl block" onClick={dismiss}>
              <Icon name="check" /> {t('sound.gotIt')}
            </button>
          </div>
        </div>
      </>
    );
  }

  const fresh = last && now - last.at < 20_000;
  const centreIcon: IconName = !listening ? 'pause' : fresh ? (soundDef(last.code)?.icon ?? 'ear') : 'ear';

  return (
    <main className="shell" aria-label={t('role.sound.short')}>
      <TopBar
        title={t('sound.eyebrow')}
        status={
          <span className="status" role="status">
            <span className={`dot ${listening ? 'ok' : 'info'}`} />
            {listening ? t('sound.listening') : t('sound.paused')}
            {demo ? ` · ${t('common.demo')}` : ''}
          </span>
        }
        right={
          <>
            <IconButton icon={listening ? 'pause' : 'mic'} label={listening ? t('sound.stop') : t('sound.start')} onClick={() => setListening((x) => !x)} />
            <IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />
          </>
        }
      />

      {micError && (
        <div className="card tight lit" role="alert">
          {t('sound.micDenied')}
        </div>
      )}

      <div className="cols">
        <div className="stack" style={{ gap: 16 }}>
          <section className="frame" aria-label={t('sound.level')} style={{ padding: '18px 16px' }}>
            {listening && <Corners />}
            <Lens className="sound-lens">
              <Icon name={centreIcon} />
            </Lens>
            <div className="row spread end" style={{ marginBottom: 14 }}>
              <div>
                <div className="display">{fresh ? last.label : levelWord(levels[levels.length - 1])}</div>
                <div className="label" style={{ marginTop: 6 }}>
                  {last ? (fresh ? ago(last.at, now) : `${t('sound.last')}: ${last.label}, ${ago(last.at, now)}`) : t('sound.none')}
                </div>
              </div>
            </div>
            <Strip levels={levels} marks={marks} label={t('sound.level')} />
            {!listening && (
              <button className="btn primary xl block" style={{ marginTop: 18 }} onClick={() => setListening(true)}>
                <Icon name="mic" /> {t('sound.start')}
              </button>
            )}
          </section>

          {banner && (
            <div className="card tight row" role="status">
              <span className="disc fire">
                <Icon name={banner.icon} />
              </span>
              <strong className="grow">{banner.label}</strong>
              <span className="label">{ago(banner.at, now)}</span>
            </div>
          )}

          {settings.sounds.enabled['cooker-whistle'] !== false && (
            <section className={`card xl stack ${cookerDone ? 'lit' : ''}`} aria-label={t('sound.whistles')} style={{ gap: 18 }}>
              <div className="row spread top">
                <span className="cap">
                  <b>{t('sound.whistles')}</b>
                  <span className="muted">{cookerDone ? t('sound.whistleDone') : t('sound.cooker-whistle')}</span>
                </span>
                {whistles > 0 && (
                  <button className="chip" onClick={resetWhistles}>
                    {t('sound.reset')}
                  </button>
                )}
              </div>
              <div className="row spread end wrap">
                <div className="huge-num num">
                  {whistles}
                  <span className="unit">/ {target}</span>
                </div>
                <div className="stack" style={{ alignItems: 'flex-end', gap: 8 }}>
                  <span className="label">{t('sound.whistleTarget')}</span>
                  <div className="row">
                    <IconButton icon="minus" label={t('sound.fewer')} onClick={() => setTarget(-1)} />
                    <IconButton icon="plus" label={t('sound.more')} onClick={() => setTarget(1)} />
                  </div>
                </div>
              </div>
              <span className="pips" aria-hidden="true">
                {Array.from({ length: target }, (_, i) => (
                  <i key={i} className={i < whistles ? 'on' : ''} />
                ))}
              </span>
            </section>
          )}
        </div>

        <div className="stack" style={{ gap: 16 }}>
          <div className="row spread wrap" style={{ padding: '10px 4px 0' }}>
            <span className="eyebrow">{t('sound.library')}</span>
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
          <div className="grid-2">
            {SOUNDS.map((s) => {
              const p = precision.find((x) => x.code === s.code);
              const on = settings.sounds.enabled[s.code] !== false;
              return (
                <button key={s.code} className="tile" role="switch" aria-checked={on} onClick={() => toggleSound(s.code, !on)}>
                  <span className="row spread" style={{ width: '100%' }}>
                    <Icon name={s.icon} />
                    <span className="mini" aria-hidden="true" />
                  </span>
                  <span>
                    <span className={`dot ${s.tone}`} />
                    {t(`sound.${s.code}`)}
                    {(p?.precision ?? null) !== null ? (
                      <span className="label" style={{ display: 'block', marginTop: 4 }}>
                        {t('sound.precision', { n: Math.round(p!.precision! * 100) })}
                      </span>
                    ) : s.beta ? (
                      <span className="label" style={{ display: 'block', marginTop: 4 }}>
                        {t('sound.betterTaught')}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          {settings.customSounds.length > 0 && (
            <section className="card list" aria-label={t('sound.custom')}>
              {settings.customSounds.map((c) => (
                <div className="list-item" key={c.id}>
                  <span className={`disc ${c.urgent ? 'fire' : ''}`}>
                    <Icon name="ear" />
                  </span>
                  <div className="grow">
                    <div className="strong">{c.name}</div>
                    <div className="label">{t('sound.taughtFrom', { n: c.embeddings.length })}</div>
                  </div>
                  <IconButton icon="x" label={t('sound.forget', { name: c.name })} onClick={() => update((s) => ({ ...s, customSounds: s.customSounds.filter((x) => x.id !== c.id) }))} />
                </div>
              ))}
            </section>
          )}
          <button className="btn light xl block" onClick={() => setTeach(true)}>
            <Icon name="plus" /> {t('sound.teach')}
          </button>

          {recent.length > 0 && (
            <section className="card stack" aria-label={t('sound.history')}>
              <span className="eyebrow">{t('sound.history')}</span>
              <div className="list">
                {recent.map((e) => (
                  <div className="list-item" key={e.at}>
                    <span className={`dot ${soundDef(e.code)?.tone ?? 'door'}`} style={{ margin: 0 }} />
                    <div className="grow">
                      <div className="strong">{e.label}</div>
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
        </div>
      </div>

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
  const needed = 3;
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
        setMessage('');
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
      <div className="stack" style={{ gap: 20 }}>
        <div className="row spread">
          <h2 className="title">{t('teach.title')}</h2>
          <IconButton icon="x" label={t('common.close')} onClick={onClose} />
        </div>
        <label className="field">
          <span className="label">{t('teach.name')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('teach.namePlaceholder')} />
        </label>
        <div className="card stack" style={{ gap: 16 }}>
          <div className="row spread end">
            <span className="big-num num">
              {examples.length}
              <span className="unit">/ {needed}</span>
            </span>
            <span className="label" style={{ textAlign: 'right', maxWidth: '62%' }}>
              {recording ? t('teach.recording') : t('teach.recordHint')}
            </span>
          </div>
          <Strip levels={Array.from({ length: 44 }, (_, i) => (i / 44 < level ? 1 : 0))} marks={examples.map((_, i) => i * 8 + 3)} />
          <button className="btn primary xl block" disabled={recording || examples.length >= total} onClick={() => void record()}>
            <Icon name="mic" /> {recording ? t('teach.recording') : examples.length >= needed ? t('teach.oneMore') : t('teach.record')}
          </button>
          {(message || agreement !== null) && (
            <span className="label" role="status">
              {message || t('teach.agreement', { n: Math.round(agreement! * 100) })}
              {!message && agreement! < 0.85 ? ` ${t('teach.agreementLow')}` : ''}
            </span>
          )}
        </div>
        <div className="list">
          <ToggleRow label={t('teach.urgent')} checked={urgent} onChange={setUrgent} />
          <ToggleRow label={t('teach.relay')} checked={relay} onChange={setRelay} />
        </div>
        <button className="btn light block xl" disabled={examples.length < needed || !name.trim()} onClick={() => onSave({ id: newDeviceId(), name: name.trim(), embeddings: examples, urgent, relay })}>
          {t('teach.save')}
        </button>
      </div>
    </Modal>
  );
}
