import { en, type StringKey } from './en';
import { hi } from './hi';
import type { AlertEvent } from '../core/types';

export type Language = 'en' | 'hi';
export const LANGUAGES: { code: Language; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'हिन्दी' },
];

const dictionaries: Record<Language, Partial<Record<StringKey, string>>> = { en, hi };

let current: Language = 'en';

export function setLanguage(lang: Language) {
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

export function t(key: StringKey | string, vars: Record<string, string | number> = {}): string {
  const raw = dictionaries[current][key as StringKey] ?? en[key as StringKey] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

/** Human label for any alert code: needs, sounds, sensors, custom sounds. */
export function labelFor(e: Pick<AlertEvent, 'kind' | 'code' | 'label'>): string {
  if (e.label) return e.label;
  if (e.kind === 'test') return t('test.alert');
  if (e.kind === 'device-alarm') return t('device-alarm');
  if (e.code.startsWith('custom:')) return t('sound.custom');
  for (const prefix of ['need.', 'sound.', 'sensor.']) {
    const k = prefix + e.code;
    if (k in en) return t(k);
  }
  return e.code;
}

export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 5) return t('common.now');
  if (s < 60) return t('common.secAgo', { n: s });
  if (s < 3600) return t('common.minAgo', { n: Math.round(s / 60) });
  if (s < 86400) return t('common.hourAgo', { n: Math.round(s / 3600) });
  return t('common.dayAgo', { n: Math.round(s / 86400) });
}

/** The text caregivers read in the notification and SMS. Kept short: it is read half-awake. */
export function alertText(e: AlertEvent) {
  const what = labelFor(e);
  const from = e.from || t('call.someone');
  const urgent = e.urgency === 'urgent';
  const title =
    e.kind === 'test'
      ? `${t('test.alert')}: ${from}`
      : e.kind === 'call'
        ? t('care.needs', { from })
        : `${urgent ? '⚠ ' : ''}${from}: ${what}`;
  const again = e.step > 0 ? ` (${t('care.step', { n: e.step + 1 })})` : '';
  return {
    title: title + again,
    message: e.kind === 'call' ? t('call.button') : what,
    ackLabel: t('care.onMyWay'),
    sms: `${title}${again}. Home Alert Hub`,
  };
}
