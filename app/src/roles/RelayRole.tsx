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
import { keepAwake, rearmWakeLockOnVisible } from '../platform/device';
import { Icon } from '../ui/icons';
import { Frame, IconButton, LinkStatus, Strip, TopBar, useTick } from '../ui/kit';
import { TeachSound } from './SoundRole';

const STRIP = 48;

export function RelayRole() {
  const { settings, update, hub, link, demo, go } = useApp();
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
    const s = settingsRef.current;
    // Only urgent sounds are relayed: the machine alarm(s) and smoke alarms.
    const enabled = { 'smoke-alarm': s.sounds.enabled['smoke-alarm'] !== false };
    const make = (sr: number) => new SoundEngine({ sampleRate: sr, enabled, sensitivity: s.sounds.sensitivity, custom: s.customSounds });
    const onFrame = (frame: Float32Array, t0: number) => {
      const e = engine.current;
      if (!e) return;
      const dets = e.process(frame, t0).filter((d) => d.code === 'smoke-alarm' || d.code.startsWith('custom:'));
      setLevels((l) => [...l.slice(1), Math.max(0, Math.min(1, (e.level + 70) / 60))]);
      setMarks((m) => m.map((x) => x - 1).filter((x) => x >= 0));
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

  if (dim)
    return (
      <main className="takeover dark" onClick={() => setDim(false)} style={{ background: '#000', justifyContent: 'center', alignItems: 'center' }}>
        <span className="status live">
          <span className="dot orange" /> {t('sound.listening')} · {t('relay.wake')}
        </span>
      </main>
    );

  return (
    <main className="shell" aria-label={t('role.relay.short')}>
      <TopBar
        eyebrow={t('relay.eyebrow')}
        right={
          <>
            <IconButton icon="moon" label={t('relay.dim')} onClick={() => setDim(true)} />
            <IconButton icon="chart" label={t('common.metrics')} onClick={() => go('metrics')} />
            <IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />
          </>
        }
      />
      <LinkStatus state={link} demo={demo} />
      {micError && (
        <div className="card tight" role="alert">
          {t('sound.micDenied')}
        </div>
      )}
      <Frame>
        <section className="card xl stack" style={{ gap: 18 }}>
          <span className="label">{t('relay.watching')}</span>
          <h1 className="display">{watched.length ? watched.join(', ') : t('relay.teachMachine')}</h1>
          <Strip levels={levels} marks={marks} />
          <div className="legend">
            <span>
              <span className="dot orange" />
              {last ? `${t('relay.last')}: ${last.label} · ${ago(last.at, now)}` : t('relay.relaysTo')}
            </span>
          </div>
        </section>
      </Frame>
      <button className="btn primary xl block" onClick={() => setTeach(true)}>
        <Icon name="mic" /> {t('relay.teachMachine')}
      </button>
      <p className="label">{t('settings.disclaimer')}</p>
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
