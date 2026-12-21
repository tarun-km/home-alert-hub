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
import { IconButton, Modal, Toggle, useTick } from '../ui/kit';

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

  const day = date.toLocaleDateString(settings.language === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long' });
  const time = date.toLocaleTimeString(settings.language === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' });

  return (
    <main className="shell" aria-label={t('role.night.short')} style={{ justifyContent: 'space-between' }}>
      <div className="topbar">
        <span className="eyebrow">{t('night.eyebrow')}</span>
        <div className="topbar-actions">
          <IconButton icon="moon" label={t('night.record')} onClick={() => setSetup(true)} />
          <IconButton icon="settings" label={t('common.settings')} onClick={() => go('settings')} />
        </div>
      </div>

      <section className="stack" style={{ gap: 14, alignItems: 'center', textAlign: 'center', marginTop: '6vh' }}>
        <div className="clock num" aria-label={time}>
          {time}
        </div>
        <div className="title">{day}</div>
        <div className="display" style={{ fontSize: '2.2rem', marginTop: 24, maxWidth: 460 }}>
          {reassure ? t('night.wait', { name: reassure.ackBy && reassure.ackBy !== 'phone' ? reassure.ackBy : carer }) : night ? settings.night.message || t('night.message') : t('night.day')}
        </div>
        {!reassure && night && <p className="subtitle muted">{t('night.nearby', { name: carer })}</p>}
        {reassure && (
          <span className="orange" aria-hidden="true">
            <Icon name="heart" className="icon" />
          </span>
        )}
      </section>

      <div className="stack">
        <button className="btn primary xl block" style={{ minHeight: 110, fontSize: '1.6rem' }} onClick={askHelp}>
          <Icon name="bell" /> {t('night.help')}
        </button>
        {demo && peers && (
          <button className="chip" style={{ alignSelf: 'center' }} onClick={() => peers.raise('bed-exit', 'sensor')}>
            {t('night.simulate')}
          </button>
        )}
      </div>

      {setup && (
        <NightSetup
          onClose={() => setSetup(false)}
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
  value,
  onChange,
  speech,
  onSpeech,
}: {
  onClose: () => void;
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
    <Modal onClose={onClose} label={t('night.record')}>
      <div className="stack" style={{ gap: 16 }}>
        <div className="card-row">
          <h2 className="title">{t('night.eyebrow')}</h2>
          <IconButton icon="x" label={t('common.close')} onClick={onClose} />
        </div>
        <label className="field">
          <span className="label">{t('setup.name.caregiver')}</span>
          <input className="input" value={value.caregiverName} onChange={(e) => onChange({ ...value, caregiverName: e.target.value })} />
        </label>
        <label className="field">
          <span className="label">{t('night.message')}</span>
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
          <div className="row">
            <button className={`btn ${recording ? 'primary' : ''}`} onClick={() => void record()}>
              <Icon name={recording ? 'pause' : 'mic'} /> {recording ? t('common.done') : t('night.record')}
            </button>
            {value.voiceClip && (
              <button className="btn ghost" onClick={() => void new Audio(value.voiceClip).play()}>
                <Icon name="play" /> {t('night.play')}
              </button>
            )}
          </div>
        </div>
        <div className="list-item">
          <div className="grow">{t('settings.speech')}</div>
          <Toggle checked={speech} onChange={onSpeech} label={t('settings.speech')} />
        </div>
      </div>
    </Modal>
  );
}
