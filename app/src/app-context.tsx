import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { AlertHub } from './core/hub';
import { LoopbackTransport, NtfyTransport, type LinkState } from './core/transport';
import {
  loadAlerts,
  loadDevices,
  loadSettings,
  loadSoundEvents,
  loadWakeTests,
  saveAlerts,
  saveDevices,
  saveSettings,
  saveSoundEvents,
  saveWakeTests,
} from './core/store';
import type { SoundEvent, WakeTest } from './core/metrics';
import type { Settings } from './core/types';
import { alertText, setLanguage } from './i18n';
import { appSend, battery, sendSms } from './platform/device';
import { setSiren } from './platform/sound';
import { DEMO_TOPIC, demoSettings, isDemo, startDemoPeers, type DemoPeers } from './demo';

export type Screen = 'home' | 'settings' | 'metrics';

interface AppValue {
  settings: Settings;
  update: (patch: Partial<Settings> | ((s: Settings) => Settings)) => void;
  hub: AlertHub | null;
  link: LinkState | 'none';
  demo: boolean;
  peers: DemoPeers | null;
  screen: Screen;
  go: (s: Screen) => void;
  soundEvents: SoundEvent[];
  addSoundEvent: (e: SoundEvent) => void;
  markSoundEvent: (at: number, falseAlarm: boolean) => void;
  wakeTests: WakeTest[];
  addWakeTest: (w: WakeTest) => void;
  /** Bumped whenever hub state changes, so screens re-render. */
  version: number;
  /** Screenshot / walkthrough state from the URL (?state=...). */
  shot: string | null;
}

const Ctx = createContext<AppValue | null>(null);

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

function urlParams() {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return new URLSearchParams();
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const params = urlParams();
  const demoRole = params.get('demo') as Settings['role'] | null;
  const shot = params.get('state');
  const persist = !demoRole;

  const [settings, setSettings] = useState<Settings>(() => {
    const s = loadSettings();
    if (demoRole) return demoSettings(demoRole, { ...s, language: (params.get('lang') as Settings['language']) ?? s.language });
    return s;
  });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  setLanguage(settings.language);

  const update = useCallback(
    (patch: Partial<Settings> | ((s: Settings) => Settings)) => {
      setSettings((prev) => {
        const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
        if (persist) saveSettings(next);
        settingsRef.current = next;
        return next;
      });
    },
    [persist],
  );

  const [version, bump] = useReducer((x: number) => x + 1, 0);
  const [link, setLink] = useState<LinkState | 'none'>('none');
  const [screen, setScreen] = useState<Screen>((params.get('screen') as Screen) ?? 'home');
  const [soundEvents, setSoundEvents] = useState<SoundEvent[]>(() => (persist ? loadSoundEvents() : []));
  const [wakeTests, setWakeTests] = useState<WakeTest[]>(() => (persist ? loadWakeTests() : []));
  const demo = isDemo(settings);

  const hubKey = `${settings.setupDone}|${settings.topic}|${settings.server}|${settings.token}|${settings.role}|${settings.deviceId}`;
  const hub = useMemo(() => {
    const s = settingsRef.current;
    if (!s.setupDone || !s.topic) return null;
    const transport = s.topic === DEMO_TOPIC ? new LoopbackTransport(300) : new NtfyTransport(s.server, s.token, appSend);
    return new AlertHub({
      transport,
      settings: () => settingsRef.current,
      platform: { siren: setSiren, sms: sendSms, battery },
      text: alertText,
      initialRecords: persist && s.topic !== DEMO_TOPIC ? loadAlerts() : [],
      initialDevices: persist && s.topic !== DEMO_TOPIC ? loadDevices() : [],
      onPersist: persist && s.topic !== DEMO_TOPIC ? (r, d) => (saveAlerts(r), saveDevices(d)) : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hubKey]);

  const [peers, setPeers] = useState<DemoPeers | null>(null);

  useEffect(() => {
    if (!hub) {
      setLink('none');
      return;
    }
    const off = hub.on((e) => {
      if (e.type === 'link') setLink(e.state);
      bump();
    });
    hub.start();
    let p: DemoPeers | null = null;
    if (demo) {
      p = startDemoPeers(settingsRef.current.role, shot ? 1800 : 5000);
      setPeers(p);
    }
    return () => {
      off();
      hub.dispose();
      p?.stop();
      setPeers(null);
    };
  }, [hub, demo, shot]);

  const addSoundEvent = useCallback(
    (e: SoundEvent) =>
      setSoundEvents((list) => {
        const next = [...list, e].slice(-500);
        if (persist) saveSoundEvents(next);
        return next;
      }),
    [persist],
  );
  const markSoundEvent = useCallback(
    (at: number, falseAlarm: boolean) =>
      setSoundEvents((list) => {
        const next = list.map((x) => (x.at === at ? { ...x, falseAlarm } : x));
        if (persist) saveSoundEvents(next);
        return next;
      }),
    [persist],
  );
  const addWakeTest = useCallback(
    (w: WakeTest) =>
      setWakeTests((list) => {
        const next = [...list, w];
        if (persist) saveWakeTests(next);
        return next;
      }),
    [persist],
  );

  // Theme and accessibility attributes live on <html> so CSS can adapt everything at once.
  useEffect(() => {
    const el = document.documentElement;
    el.style.setProperty('--scale', String(settings.a11y.textScale));
    el.dataset.contrast = settings.a11y.contrast;
    el.dataset.motion = settings.a11y.reduceMotion ? 'reduce' : 'full';
    el.dataset.role = settings.role;
  }, [settings.a11y, settings.role]);

  const value: AppValue = {
    settings,
    update,
    hub,
    link,
    demo,
    peers,
    screen,
    go: setScreen,
    soundEvents,
    addSoundEvent,
    markSoundEvent,
    wakeTests,
    addWakeTest,
    version,
    shot,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
