/** Stable codes for needs, sounds and sensor events. Labels live in i18n; codes never change. */
import type { IconName } from '../ui/icons';
import type { Urgency } from './types';

export interface NeedDef {
  code: string;
  icon: IconName;
  urgency: Urgency;
  defaultOn: boolean;
}

export const NEEDS: NeedDef[] = [
  { code: 'water', icon: 'droplet', urgency: 'normal', defaultOn: true },
  { code: 'pain', icon: 'bolt', urgency: 'urgent', defaultOn: true },
  { code: 'turn', icon: 'turn', urgency: 'normal', defaultOn: true },
  { code: 'toilet', icon: 'toilet', urgency: 'normal', defaultOn: true },
  { code: 'temperature', icon: 'thermo', urgency: 'normal', defaultOn: true },
  { code: 'breathing', icon: 'wind', urgency: 'urgent', defaultOn: true },
  { code: 'suction', icon: 'pulse', urgency: 'urgent', defaultOn: false },
  { code: 'company', icon: 'user', urgency: 'info', defaultOn: false },
];

export interface SoundDef {
  code: string;
  icon: IconName;
  urgency: Urgency;
  /** Colour token used for the event dot, flash and history. */
  tone: 'alarm' | 'kitchen' | 'door' | 'info';
  /** Vibration pattern in ms, distinct per sound so it can be told apart by touch. */
  vibration: number[];
  beta?: boolean;
}

export const SOUNDS: SoundDef[] = [
  { code: 'smoke-alarm', icon: 'flame', urgency: 'urgent', tone: 'alarm', vibration: [600, 200, 600, 200, 600, 200, 600] },
  { code: 'cooker-whistle', icon: 'cooker', urgency: 'normal', tone: 'kitchen', vibration: [300, 120, 300, 120, 900] },
  { code: 'appliance-beep', icon: 'beep', urgency: 'info', tone: 'kitchen', vibration: [120, 80, 120, 80, 120] },
  { code: 'doorbell', icon: 'door', urgency: 'normal', tone: 'door', vibration: [400, 150, 150], beta: true },
  { code: 'knock', icon: 'knock', urgency: 'normal', tone: 'door', vibration: [90, 90, 90, 90, 90, 90, 90] },
  { code: 'loud-sound', icon: 'wave', urgency: 'info', tone: 'info', vibration: [800] },
];

export const SENSOR_CODES = ['bed-exit', 'door-open', 'stove-hot', 'power-out', 'battery-low', 'node-offline'] as const;

export function soundDef(code: string): SoundDef | undefined {
  return SOUNDS.find((s) => s.code === code);
}

export function needDef(code: string): NeedDef | undefined {
  return NEEDS.find((n) => n.code === code);
}
