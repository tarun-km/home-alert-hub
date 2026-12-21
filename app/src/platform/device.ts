/**
 * Device features behind one interface. Each call picks the best available path:
 * Android app (Capacitor plugins), Windows app (Electron preload), or plain browser.
 */
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { Haptics } from '@capacitor/haptics';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { LocalNotifications } from '@capacitor/local-notifications';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { isPublicServer } from '../core/budget';
import { webSend, type HttpRequest, type HttpResponse, type HttpSend } from '../core/transport';

interface ElectronBridge {
  electron: true;
  setKeepAwake(on: boolean): void;
  notify(title: string, body: string): void;
  focus(): void;
  http(request: HttpRequest): Promise<HttpResponse>;
}

interface SmsPlugin {
  send(options: { numbers: string[]; text: string }): Promise<{ sent: number }>;
}

const SmsFallback = registerPlugin<SmsPlugin>('SmsFallback');

declare global {
  interface Window {
    hah?: ElectronBridge;
  }
}

export const platform = {
  get native(): boolean {
    return Capacitor.isNativePlatform();
  },
  get electron(): boolean {
    return !!window.hah?.electron;
  },
  get name(): 'android' | 'windows' | 'web' {
    if (Capacitor.getPlatform() === 'android') return 'android';
    if (window.hah?.electron) return 'windows';
    return 'web';
  },
};

/**
 * Sends a request the way an installed app does: from native code on Android and from the main
 * process on Windows. In a plain browser it is an ordinary web request.
 */
export const appSend: HttpSend = async (r) => {
  if (platform.native) {
    const res = await CapacitorHttp.request({ url: r.url, method: r.method, headers: r.headers, data: r.body, responseType: 'text', connectTimeout: 8000, readTimeout: 8000 });
    return { status: res.status, text: typeof res.data === 'string' ? res.data : JSON.stringify(res.data) };
  }
  if (platform.electron) return window.hah!.http(r);
  return webSend(r);
};

/** ntfy.sh does not accept messages from web pages, so the browser version needs its own server. */
export function cannotSend(server: string): boolean {
  return platform.name === 'web' && isPublicServer(server);
}

let vibrateTimers: ReturnType<typeof setTimeout>[] = [];

/** Vibration pattern [on, off, on, ...] in ms. */
export function vibrate(pattern: number[]): void {
  vibrateTimers.forEach(clearTimeout);
  vibrateTimers = [];
  if (platform.native) {
    let at = 0;
    pattern.forEach((ms, i) => {
      if (i % 2 === 0) vibrateTimers.push(setTimeout(() => void Haptics.vibrate({ duration: ms }).catch(() => {}), at));
      at += ms;
    });
    return;
  }
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}

export function stopVibration(): void {
  vibrateTimers.forEach(clearTimeout);
  vibrateTimers = [];
  try {
    navigator.vibrate?.(0);
  } catch {
    /* not supported */
  }
}

let wakeLock: { release(): Promise<void> } | null = null;

/** Keep the screen and CPU awake: needed for listening and for alarms that must ring. */
export async function keepAwake(on: boolean): Promise<void> {
  try {
    if (platform.native) {
      await (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep());
      return;
    }
    if (platform.electron) {
      window.hah!.setKeepAwake(on);
    }
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
    if (on && nav.wakeLock && !wakeLock) wakeLock = await nav.wakeLock.request('screen');
    if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    /* best effort */
  }
}

/** Re-acquire the screen wake lock when the page becomes visible again. */
export function rearmWakeLockOnVisible(wanted: () => boolean): () => void {
  const fn = () => {
    if (document.visibilityState === 'visible' && wanted()) {
      wakeLock = null;
      void keepAwake(true);
    }
  };
  document.addEventListener('visibilitychange', fn);
  return () => document.removeEventListener('visibilitychange', fn);
}

const LANG: Record<string, string> = { en: 'en-IN', hi: 'hi-IN' };

export async function speak(text: string, language: string): Promise<void> {
  const lang = LANG[language] ?? 'en-IN';
  try {
    if (platform.native) {
      await TextToSpeech.speak({ text, lang, rate: 0.9, volume: 1, category: 'playback' });
      return;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = 0.9;
      window.speechSynthesis.speak(u);
    }
  } catch {
    /* no speech engine: text is always on screen too */
  }
}

let notifyId = 1;
export async function notify(title: string, body: string): Promise<void> {
  try {
    if (platform.native) {
      await LocalNotifications.schedule({ notifications: [{ id: notifyId++, title, body }] });
      return;
    }
    if (platform.electron) {
      window.hah!.notify(title, body);
      window.hah!.focus();
      return;
    }
    if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body });
  } catch {
    /* best effort */
  }
}

export async function askNotificationPermission(): Promise<boolean> {
  try {
    if (platform.native) return (await LocalNotifications.requestPermissions()).display === 'granted';
    if ('Notification' in window) return (await Notification.requestPermission()) === 'granted';
  } catch {
    /* ignore */
  }
  return false;
}

/** SMS without user interaction is only possible in the Android app (SEND_SMS permission). */
export async function sendSms(numbers: string[], text: string): Promise<boolean> {
  if (Capacitor.getPlatform() !== 'android') return false;
  try {
    const r = await SmsFallback.send({ numbers, text });
    return r.sent > 0;
  } catch {
    return false;
  }
}

export function smsAvailable(): boolean {
  return Capacitor.getPlatform() === 'android';
}

export async function battery(): Promise<{ level?: number; charging?: boolean }> {
  const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> };
  if (!nav.getBattery) return {};
  const b = await nav.getBattery();
  return { level: b.level, charging: b.charging };
}

let torchTrack: MediaStreamTrack | null = null;

/** Phone torch as a visual alert. Works on Android Chrome and WebView with camera permission. */
export async function torch(on: boolean): Promise<boolean> {
  try {
    if (on && !torchTrack) {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      torchTrack = stream.getVideoTracks()[0];
    }
    if (!torchTrack) return false;
    await torchTrack.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
    if (!on) {
      torchTrack.stop();
      torchTrack = null;
    }
    return true;
  } catch {
    torchTrack?.stop();
    torchTrack = null;
    return false;
  }
}

/** Blink the torch: max 2 flashes per second, below the photosensitivity limit of 3. */
export function torchBlink(times: number): void {
  let i = 0;
  const step = async () => {
    if (i >= times * 2) {
      await torch(false);
      return;
    }
    await torch(i % 2 === 0);
    i++;
    setTimeout(() => void step(), 250);
  };
  void step();
}
