/** Local persistence. Everything stays on this device; nothing is uploaded except alerts themselves. */
import { DEFAULT_LADDER } from './escalation';
import { NEEDS, SOUNDS } from './catalog';
import { newDeviceId } from './ids';
import type { WakeTest, SoundEvent } from './metrics';
import type { AlertRecord, DeviceSeen, Settings } from './types';

const KEY = {
  settings: 'hah.settings.v1',
  alerts: 'hah.alerts.v1',
  sounds: 'hah.sounds.v1',
  wake: 'hah.wake.v1',
  devices: 'hah.devices.v1',
};

export const DEFAULT_SERVER = 'https://ntfy.sh';

export function defaultSettings(): Settings {
  return {
    setupDone: false,
    role: 'call',
    deviceId: newDeviceId(),
    deviceName: '',
    personName: '',
    server: DEFAULT_SERVER,
    topic: '',
    token: '',
    language: 'en',
    a11y: { textScale: 1, contrast: 'standard', reduceMotion: false, speech: true, haptics: true, torch: false },
    input: { mode: 'direct', scanMs: 1500, dwellMs: 1200, debounceMs: 400, holdMs: 0, confirmSec: 0 },
    needs: NEEDS.filter((n) => n.defaultOn).map((n) => n.code),
    ladder: DEFAULT_LADDER.map((s) => ({ ...s })),
    smsNumbers: [],
    sounds: {
      enabled: Object.fromEntries(SOUNDS.map((s) => [s.code, s.code !== 'loud-sound'])),
      sensitivity: 1,
      relayUrgent: true,
      cookerTarget: 3,
    },
    customSounds: [],
    night: { caregiverName: '', message: '', voiceClip: '', from: '21:30', to: '07:00' },
    alarm: { variant: 'ab', volume: 1 },
    heartbeatMin: 5,
  };
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function read<T>(key: string, fallback: T): T {
  const s = storage();
  if (!s) return fallback;
  try {
    const raw = s.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the app keeps working in memory */
  }
}

/** Merge stored settings over defaults so new fields get sane values after an update. */
export function loadSettings(): Settings {
  const d = defaultSettings();
  const s = read<Partial<Settings>>(KEY.settings, {});
  return {
    ...d,
    ...s,
    a11y: { ...d.a11y, ...s.a11y },
    input: { ...d.input, ...s.input },
    sounds: { ...d.sounds, ...s.sounds, enabled: { ...d.sounds.enabled, ...s.sounds?.enabled } },
    night: { ...d.night, ...s.night },
    alarm: { ...d.alarm, ...s.alarm },
    ladder: s.ladder?.length ? s.ladder : d.ladder,
  };
}

export function saveSettings(s: Settings): void {
  write(KEY.settings, s);
}

export function loadAlerts(): AlertRecord[] {
  return read<AlertRecord[]>(KEY.alerts, []);
}
export function saveAlerts(list: AlertRecord[]): void {
  write(KEY.alerts, list.slice(-300));
}

export function loadSoundEvents(): SoundEvent[] {
  return read<SoundEvent[]>(KEY.sounds, []);
}
export function saveSoundEvents(list: SoundEvent[]): void {
  write(KEY.sounds, list.slice(-500));
}

export function loadWakeTests(): WakeTest[] {
  return read<WakeTest[]>(KEY.wake, []);
}
export function saveWakeTests(list: WakeTest[]): void {
  write(KEY.wake, list.slice(-200));
}

export function loadDevices(): DeviceSeen[] {
  return read<DeviceSeen[]>(KEY.devices, []);
}
export function saveDevices(list: DeviceSeen[]): void {
  write(KEY.devices, list.slice(-50));
}

export function clearAll(): void {
  const s = storage();
  Object.values(KEY).forEach((k) => s?.removeItem(k));
}
