/**
 * Demo mode: the whole system on one device, with no account and no network.
 * Simulated peers (a caregiver phone, a bedside device) talk to this device over the
 * in-page loopback transport, and the Sound role is fed a simulated household so the
 * real detectors can be seen working. Everything shown in demo mode is labelled "Demo".
 */
import { AlertHub } from './core/hub';
import { LoopbackTransport } from './core/transport';
import { defaultSettings } from './core/store';
import { alertText } from './i18n';
import { concat, mix, noise, tone } from './audio/dsp';
import { FRAME_SIZE } from './audio/detectors';
import type { Role, Settings } from './core/types';

export const DEMO_TOPIC = 'hah-demohouseholdxyz2';

export function isDemo(s: Settings): boolean {
  return s.topic === DEMO_TOPIC;
}

export function demoSettings(role: Role, base: Settings = defaultSettings()): Settings {
  const names: Record<Role, string> = {
    call: 'Ravi',
    sound: 'Meera',
    caregiver: 'Anita',
    night: 'Amma',
    relay: 'Ventilator room',
  };
  return {
    ...base,
    setupDone: true,
    role,
    topic: DEMO_TOPIC,
    deviceName: names[role],
    personName: role === 'night' ? 'Amma' : '',
    night: { ...base.night, caregiverName: 'Anita' },
    input: { ...base.input, mode: role === 'call' ? 'scan' : base.input.mode },
  };
}

const quietPlatform = { siren: () => {}, sms: async () => false, battery: async () => ({ level: 0.82, charging: true }) };

export interface DemoPeers {
  /** Make the simulated person raise an alert (for the caregiver and night screens). */
  raise(code: string, kind?: 'call' | 'need' | 'sensor' | 'sound' | 'device-alarm'): void;
  stop(): void;
}

/** Starts simulated devices that complete the household around this one. */
export function startDemoPeers(role: Role, ackAfterMs = 5000): DemoPeers {
  const hubs: AlertHub[] = [];
  const make = (r: Role, name: string, id: string) => {
    const s: Settings = { ...defaultSettings(), role: r, deviceName: name, deviceId: id, topic: DEMO_TOPIC, setupDone: true };
    const hub = new AlertHub({ transport: new LoopbackTransport(250), settings: () => s, platform: quietPlatform, text: alertText });
    hub.start();
    hubs.push(hub);
    return hub;
  };

  if (role !== 'caregiver') {
    const carer = make('caregiver', 'Anita', 'demo-carer');
    carer.on((e) => {
      if (e.type === 'incoming' && e.record.event.urgency !== 'info') {
        const id = e.record.event.id;
        setTimeout(() => carer.acknowledge(id), ackAfterMs);
      }
    });
    make('caregiver', 'Suresh', 'demo-carer2');
  }
  let person: AlertHub | null = null;
  if (role === 'caregiver' || role === 'night') {
    person = make('call', 'Ravi', 'demo-person');
    make('relay', 'Ventilator room', 'demo-relay');
  }
  return {
    raise(code, kind = 'call') {
      const urgent = ['help', 'pain', 'breathing', 'smoke-alarm', 'bed-exit', 'device-alarm'].includes(code) || kind === 'call';
      person?.raise({ kind, code, urgency: urgent ? 'urgent' : 'normal' });
    },
    stop() {
      hubs.forEach((h) => h.dispose());
    },
  };
}

/**
 * A simulated household for the Sound role: quiet room tone with a cooker whistle,
 * microwave beeps, a knock and a smoke alarm on a loop. Frames go through the real detectors.
 */
export function startDemoFeed(sampleRate: number, onFrame: (frame: Float32Array, t: number) => void): () => void {
  const sr = sampleRate;
  const room = (s: number) => noise(s, sr, 0.003, Math.floor(Math.random() * 1000));
  const bandHiss = (s: number) => {
    const n = Math.round(s * sr);
    const out = new Float32Array(n);
    for (let k = 0; k < 60; k++) {
      const hz = 1500 + Math.random() * 4500;
      const ph = Math.random() * 6.28;
      for (let i = 0; i < n; i++) out[i] += Math.sin((2 * Math.PI * hz * i) / sr + ph) / 60;
    }
    return out;
  };
  const whistle = () => mix(mix(bandHiss(2.2), tone(2900, 2.2, sr, 0.12)), room(2.2));
  const beeps = () => concat(tone(2000, 0.25, sr, 0.3), room(0.25), tone(2000, 0.25, sr, 0.3), room(0.25), tone(2000, 0.25, sr, 0.3));
  const thud = () => {
    const t = noise(0.06, sr, 0.5, 5);
    let y = 0;
    for (let i = 0; i < t.length; i++) {
      y = y * 0.9 + t[i] * 0.1;
      t[i] = y * 6 * Math.exp(-i / (sr * 0.012));
    }
    return concat(t, room(0.3));
  };
  const smoke = () => {
    const b = () => tone(3100, 0.5, sr, 0.35);
    const g = () => room(0.5);
    return concat(b(), g(), b(), g(), b(), room(1.5));
  };
  const timeline = concat(room(2.5), whistle(), room(4), beeps(), room(4), thud(), thud(), thud(), thud(), room(4), smoke(), room(5));
  let pos = 0;
  let t = 0;
  const frameMs = (FRAME_SIZE / sr) * 1000;
  const h = setInterval(() => {
    if (pos + FRAME_SIZE > timeline.length) pos = 0;
    onFrame(timeline.slice(pos, pos + FRAME_SIZE), t);
    pos += FRAME_SIZE;
    t += FRAME_SIZE / sr;
  }, frameMs);
  return () => clearInterval(h);
}
