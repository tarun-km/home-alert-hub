/**
 * Alarm relay: a spare phone placed next to a ventilator, oxygen concentrator or other machine.
 * It listens for that machine's alarm (taught by recording it) and for smoke alarms, and relays
 * them to caregivers with the full escalation ladder. It does not connect to the medical device
 * and does not replace its own alarm: it only carries the sound further.
 */
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app-context';
import { SoundEngine, type Detection } from '../audio/detectors';
import { openMic, type MicSession } from '../audio/listener';
import { startDemoFeed } from '../demo';
import { ago, t } from '../i18n';
import { cannotSend, keepAwake, rearmWakeLockOnVisible } from '../platform/device';
import { Icon } from '../ui/icons';
import { Corners, IconButton, LinkStatus, StepStrip, Strip, TopBar, useTick } from '../ui/kit';
import { Lens, useScene } from '../ui/SceneView';
import { scene } from '../ui/scene';
import { TeachSound } from './SoundRole';

const STRIP = 60;

export function RelayRole() {
  const { settings, update, hub, link, demo, go, version } = useApp();
  const now = useTick(1000);
  const [levels, setLevels] = useState<number[]>(() => Array(STRIP).fill(0));
  const [marks, setMarks] = useState<number[]>([]);
  const [last, setLast] = useState<{ label: string; at: number } | null>(null);
  const [teach, setTeach] = useState(false);
  const [dim, setDim] = useState(false);
  const [micError, setMicError] = useState(false);
  const engine = useRef<SoundEngine | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const watched = [
    ...settings.customSounds.map((c) => c.name),
    ...(settings.sounds.enabled['smoke-alarm'] !== false ? [t('sound.smoke-alarm')] : []),
  ];

  const relay = (d: Detection) => {
    const s = settingsRef.current;
    const custom = s.customSounds.find((c) => 'custom:' + c.id === d.code);
    const label = custom?.name ?? t(`sound.${d.code}`);
    setLast({ label, at: Date.now() });
    setMarks((m) => [...m, STRIP - 1]);
    hub?.raise({ kind: 'device-alarm', code: d.code.startsWith('custom:') ? 'machine-alarm' : d.code, urgency: 'urgent', label });
  };

  useEffect(() => {
    let session: MicSession | null = null;
    let stopFeed: (() => void) | null = null;
    let cancelled = false;
    const agg = { n: 0, max: 0 };
    const s = settingsRef.current;
    // Only urgent sounds are relayed: the machine alarm(s) and smoke alarms.
    const enabled = { 'smoke-alarm': s.sounds.enabled['smoke-alarm'] !== false };
    const make = (sr: number) => new SoundEngine({ sampleRate: sr, enabled, sensitivity: s.sounds.sensitivity, custom: s.customSounds });
    const onFrame = (frame: Float32Array, t0: number) => {
      const e = engine.current;
      if (!e) return;
      const dets = e.process(frame, t0).filter((d) => d.code === 'smoke-alarm' || d.code.startsWith('custom:'));
      const level = Math.max(0, Math.min(1, (e.level + 70) / 60));
      scene.setLevel(Math.max(0, level - 0.3) * 1.4);
      agg.max = Math.max(agg.max, level);
      if (++agg.n >= 3) {
        const v = agg.max;
        agg.n = 0;
        agg.max = 0;
        setLevels((l) => [...l.slice(1), v]);
        setMarks((m) => m.map((x) => x - 1).filter((x) => x >= 0));
      }
      dets.forEach(relay);
    };
    if (demo) {
      engine.current = make(48000);
      stopFeed = startDemoFeed(48000, onFrame);
    } else {
      openMic(onFrame)
        .then((m) => {
          if (cancelled) return m.stop();
          session = m;
          engine.current = make(m.sampleRate);
        })
        .catch(() => setMicError(true));
    }
    void keepAwake(true);
    const off = rearmWakeLockOnVisible(() => true);
    return () => {
      cancelled = true;
      session?.stop();
      stopFeed?.();
      off();
      void keepAwake(false);
    };
  }, [demo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    engine.current?.update({ custom: settings.customSounds, sensitivity: settings.sounds.sensitivity });
  }, [settings.customSounds, settings.sounds.sensitivity]);

  const calls = (hub?.list() ?? []).filter((r) => r.mine && r.event.kind === 'device-alarm');
  const active = calls.find((r) => now - r.raisedAt < 5 * 60_000 && r.status !== 'cancelled' && r.status !== 'resolved');
  const step = !active ? 0 : active.status === 'acked' ? 3 : active.deliveredTo.length ? 2 : active.status === 'sent' ? 1 : 0;
  void version;

  useScene(dim ? { glow: 0.25, dim: 0.85, spin: 0.02 } : active && step < 3 ? { glow: 1, sweep: 0.9, spin: 1.7 } : { glow: 0.7, spin: 0.14 });

  if (dim)
    return (
      <main className="full" onClick={() => setDim(false)} style={{ justifyContent: 'center', alignItems: 'center' }}>
        <Lens className="night-lens" />
        <span className="label">{t('relay.wake')}</span>
      </main>
    );

  return (
    <main className="shell" aria-label={t('role.relay.short')}>
      <TopBar
        title={settings.deviceName || t('relay.eyebrow')}
        status={<LinkStatus state={link} demo={demo} blocked={cannotSend(settings.server)} />}
        right={
          <>
            <IconButton icon="moon" label={t('relay.dim')} onClick={() => setDim(true)} />
            <IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />
          </>
        }
      />
      {micError && (
        <div className="card tight lit" role="alert">
          {t('sound.micDenied')}
        </div>
      )}
      <div className="cols mid" style={{ flex: 1 }}>
        <section className="frame" style={{ padding: '18px 16px' }}>
          <Corners />
          <Lens className="sound-lens">
            <Icon name={active ? 'bell' : 'radio'} />
          </Lens>
          <p className="label">{t('relay.watching')}</p>
          <h1 className="display" style={{ margin: '4px 0 18px' }}>
            {watched.length ? watched.join(', ') : t('relay.nothing')}
          </h1>
          <Strip levels={levels} marks={marks} label={t('sound.level')} />
        </section>

        <section className="stack push" style={{ gap: 16 }}>
          {active ? (
            <div className="card xl lit stack" style={{ gap: 18 }} role="status">
              <div className="row spread top">
                <span className="cap">
                  <b>{active.event.label}</b>
                  <span className="muted">{ago(active.raisedAt, now)}</span>
                </span>
                {step < 3 && (
                  <button className="chip" onClick={() => hub?.cancel(active.event.id)}>
                    {t('relay.false')}
                  </button>
                )}
              </div>
              <p className="title">{step === 3 ? t('call.coming', { name: active.ackBy === 'phone' ? t('call.someone') : (active.ackBy ?? '') }) : t('relay.telling')}</p>
              <StepStrip step={step} />
            </div>
          ) : (
            <div className="card row">
              <span className="disc">
                <Icon name="shield" />
              </span>
              <span className="label grow">{last ? `${t('relay.last')}: ${last.label}, ${ago(last.at, now)}` : t('relay.relaysTo')}</span>
            </div>
          )}
          <button className="btn light xl block" onClick={() => setTeach(true)}>
            <Icon name="mic" /> {t('relay.teachMachine')}
          </button>
          <p className="label">{t('relay.limits')}</p>
        </section>
      </div>
      {teach && (
        <TeachSound
          demo={demo}
          defaultName={t('device-alarm')}
          urgentDefault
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
