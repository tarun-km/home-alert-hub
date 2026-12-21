/**
 * Night watch, for a person with dementia (set up by their caregiver). Design rules from
 * dementia-friendly design guidance: orientation (big clock, day, "it is night"), one short
 * sentence at a time, a familiar name and voice, warm dim colours that do not disturb sleep,
 * and no choices to make except one large "I need help".
 * Bed-exit and door sensors (ESP32 node or Home Assistant) send events; this screen answers the
 * person with reassurance while the caregiver's phone rings.
 */
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app-context';
import type { AlertRecord } from '../core/types';
import { t } from '../i18n';
import { keepAwake, rearmWakeLockOnVisible, speak } from '../platform/device';
import { chime } from '../platform/sound';
import { Icon } from '../ui/icons';
import { IconButton, Modal, ToggleRow, useTick } from '../ui/kit';
import { Lens, useScene } from '../ui/SceneView';

function inWindow(now: Date, from: string, to: string): boolean {
  const mins = now.getHours() * 60 + now.getMinutes();
  const [fh, fm] = from.split(':').map(Number);
  const [th, tm] = to.split(':').map(Number);
  const a = fh * 60 + fm;
  const b = th * 60 + tm;
  return a <= b ? mins >= a && mins < b : mins >= a || mins < b;
}

export function NightRole() {
  const { settings, update, hub, go, peers, demo, shot } = useApp();
  const now = useTick(1000);
  const [reassure, setReassure] = useState<AlertRecord | null>(null);
  const [setup, setSetup] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const date = new Date(now);
  const night = shot ? true : inWindow(date, settings.night.from, settings.night.to);
  const carer = settings.night.caregiverName || t('call.someone');

  useEffect(() => {
    document.documentElement.dataset.night = night ? 'true' : 'false';
    return () => {
      document.documentElement.dataset.night = 'false';
    };
  }, [night]);

  useEffect(() => {
    void keepAwake(true);
    const off = rearmWakeLockOnVisible(() => true);
    return () => {
      off();
      void keepAwake(false);
    };
  }, []);

  const comfort = (record: AlertRecord) => {
    setReassure(record);
    chime('coming');
    if (settings.night.voiceClip) {
      audio.current?.pause();
      audio.current = new Audio(settings.night.voiceClip);
      void audio.current.play().catch(() => {});
    } else if (settings.a11y.speech) {
      void speak(t('night.wait', { name: carer }), settings.language);
    }
    setTimeout(() => setReassure((r) => (r === record ? null : r)), 3 * 60_000);
  };

  // Sensor events from this household (bed-exit, door-open) trigger reassurance.
  useEffect(() => {
    if (!hub) return;
    return hub.on((e) => {
      if (e.type === 'incoming' && e.record.event.kind === 'sensor') comfort(e.record);
      if (e.type === 'acked' && e.record.mine) setReassure(e.record);
    });
  }, [hub, settings.night.voiceClip]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (shot === 'event' && peers) setTimeout(() => peers.raise('bed-exit', 'sensor'), 600);
  }, [shot, peers]);

  const askHelp = () => {
    if (!hub) return;
    const r = hub.raise({ kind: 'call', code: 'help', urgency: 'urgent' });
    comfort(r);
  };

  const locale = settings.language === 'hi' ? 'hi-IN' : 'en-IN';
  const day = date.toLocaleDateString(locale, { weekday: 'long' });
  const parts = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(date);
  const time = parts.filter((x) => ['hour', 'minute', 'literal'].includes(x.type)).map((x) => x.value).join('').trim();
  const period = parts.find((x) => x.type === 'dayPeriod')?.value ?? '';
  const partOfDay = t(date.getHours() < 5 || date.getHours() >= 20 ? 'night.part.night' : date.getHours() < 12 ? 'night.part.morning' : date.getHours() < 17 ? 'night.part.afternoon' : 'night.part.evening');
  const coming = reassure ? (reassure.ackBy && reassure.ackBy !== 'phone' ? reassure.ackBy : carer) : null;

  // A low lamp all night. When someone is coming the lamp gets brighter, but never floods:
  // a bright screen at 3 am would wake and upset the person it is meant to calm.
  useScene(coming ? { glow: 0.95, spin: 0.3, dim: 0.12 } : night ? { glow: 0.42, dim: 0.42, spin: 0.04 } : { glow: 0.8, spin: 0.08 });

  return (
    <main className="shell narrow" aria-label={t('role.night.short')}>
      <div className="topbar">
        <span className="title">
          {day}, {partOfDay}
        </span>
        <div className="topbar-actions" style={{ opacity: 0.6 }}>
          <IconButton icon="settings" label={t('common.settings')} onClick={() => setSetup(true)} />
        </div>
      </div>

      <section className="stack" style={{ flex: 1, justifyContent: 'center', gap: 22 }}>
        <Lens className="night-lens" />
        <div className="clock num" style={{ textAlign: 'center' }} aria-label={`${time} ${period}`}>
          {time}
          <small>{period}</small>
        </div>
      </section>

      <section className="stack center" aria-live="polite" style={{ gap: 12, minHeight: 150 }}>
        <h1 className="display">{coming ? t('night.wait', { name: coming }) : night ? settings.night.message || t('night.message') : t('night.day')}</h1>
        {!coming && <p className="title muted">{t('night.nearby', { name: carer })}</p>}
      </section>

      <button className="btn primary hero-btn block" onClick={askHelp}>
        {t('night.help')}
      </button>
      {demo && peers && (
        <button className="chip" style={{ alignSelf: 'center' }} onClick={() => peers.raise('bed-exit', 'sensor')}>
          {t('night.simulate')}
        </button>
      )}

      {setup && (
        <NightSetup
          onClose={() => setSetup(false)}
          onMore={() => go('settings')}
          value={settings.night}
          onChange={(night) => update((s) => ({ ...s, night }))}
          speech={settings.a11y.speech}
          onSpeech={(v) => update((s) => ({ ...s, a11y: { ...s.a11y, speech: v } }))}
        />
      )}
    </main>
  );
}

function NightSetup({
  onClose,
  onMore,
  value,
  onChange,
  speech,
  onSpeech,
}: {
  onClose: () => void;
  onMore: () => void;
  value: { caregiverName: string; message: string; voiceClip: string; from: string; to: string };
  onChange: (v: { caregiverName: string; message: string; voiceClip: string; from: string; to: string }) => void;
  speech: boolean;
  onSpeech: (v: boolean) => void;
}) {
  const [recording, setRecording] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);

  const record = async () => {
    if (recording) {
      rec.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((x) => x.stop());
        setRecording(false);
        const reader = new FileReader();
        reader.onload = () => onChange({ ...value, voiceClip: String(reader.result) });
        reader.readAsDataURL(new Blob(chunks, { type: r.mimeType }));
      };
      rec.current = r;
      r.start();
      setRecording(true);
      setTimeout(() => r.state === 'recording' && r.stop(), 12_000);
    } catch {
      setRecording(false);
    }
  };

  return (
    <Modal onClose={onClose} label={t('night.eyebrow')}>
      <div className="stack" style={{ gap: 20 }}>
        <div className="row spread">
          <h2 className="title">{t('night.eyebrow')}</h2>
          <IconButton icon="x" label={t('common.close')} onClick={onClose} />
        </div>
        <label className="field">
          <span className="label">{t('night.who')}</span>
          <input className="input" value={value.caregiverName} onChange={(e) => onChange({ ...value, caregiverName: e.target.value })} />
        </label>
        <label className="field">
          <span className="label">{t('night.words')}</span>
          <input className="input" value={value.message} placeholder={t('night.message')} onChange={(e) => onChange({ ...value, message: e.target.value })} />
        </label>
        <div className="grid-2">
          <label className="field">
            <span className="label">{t('night.from')}</span>
            <input className="input" type="time" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">{t('night.to')}</span>
            <input className="input" type="time" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} />
          </label>
        </div>
        <div className="card stack">
          <span className="subtitle">{t('night.record')}</span>
          <span className="label">{t('night.recordHint')}</span>
          <div className="row wrap">
            <button className={`btn ${recording ? 'primary' : 'light'}`} onClick={() => void record()}>
              <Icon name={recording ? 'pause' : 'mic'} /> {recording ? t('common.done') : t('night.recordNow')}
            </button>
            {value.voiceClip && (
              <button className="btn ghost" onClick={() => void new Audio(value.voiceClip).play()}>
                <Icon name="play" /> {t('night.play')}
              </button>
            )}
          </div>
        </div>
        <ToggleRow label={t('settings.speech')} checked={speech} onChange={onSpeech} />
        <button className="btn block" onClick={onMore}>
          {t('night.more')}
        </button>
      </div>
    </Modal>
  );
}
