/** Shared types for Home Alert Hub. Keep this file free of browser APIs so it can be unit tested. */

export type Role = 'call' | 'sound' | 'caregiver' | 'night' | 'relay';

export type AlertKind = 'call' | 'need' | 'sound' | 'sensor' | 'device-alarm' | 'power' | 'test';

export type Urgency = 'urgent' | 'normal' | 'info';

/** One alert, as it travels between devices. */
export interface AlertEvent {
  id: string;
  kind: AlertKind;
  /** What happened, as a stable code: help, water, pain, smoke-alarm, cooker-whistle, bed-exit... */
  code: string;
  urgency: Urgency;
  /** Random id of the device that raised it. */
  deviceId: string;
  /** Human name of that device or person, e.g. "Ravi's bed". */
  from: string;
  /** Sender clock, epoch ms. */
  at: number;
  /** Escalation step that produced this message (0 = first). */
  step: number;
  test: boolean;
  /** Optional free label, e.g. a custom sound's name. */
  label?: string;
}

/** Machine messages on the control topic. */
export type Control =
  | { type: 'delivered' | 'ack' | 'pass' | 'resolved' | 'cancel'; alertId: string; by: string; at: number }
  | { type: 'hb'; deviceId: string; from: string; role: Role; at: number; battery?: number; mains?: boolean };

export type AlertStatus = 'sending' | 'sent' | 'delivered' | 'acked' | 'resolved' | 'cancelled' | 'failed';

/** A local record of an alert, kept by whoever raised or received it. */
export interface AlertRecord {
  event: AlertEvent;
  mine: boolean;
  status: AlertStatus;
  raisedAt: number;
  serverAt?: number;
  deliveredAt?: number;
  deliveredTo: string[];
  ackAt?: number;
  ackBy?: string;
  /** Caregivers who answered "I can't go". */
  passedBy?: string[];
  closedAt?: number;
  steps: number;
  channels: Array<'push' | 'sms' | 'siren'>;
  error?: string;
  /** Interaction cost: ms from the person's first input to the alert being raised. */
  inputMs?: number;
  /** Alarm pattern used on the caregiver side (A/B experiment). */
  alarmVariant?: AlarmVariant;
  falseAlarm?: boolean;
}

export type AlarmVariant = 'A' | 'B';

export interface EscalationStep {
  /** Seconds after the alert is raised. */
  afterSec: number;
  push: boolean;
  siren: boolean;
  sms: boolean;
}

export type InputMode = 'touch' | 'direct' | 'scan' | 'step' | 'dwell';

export interface CustomSound {
  id: string;
  name: string;
  embeddings: number[][];
  relay: boolean;
  urgent: boolean;
}

export interface Settings {
  setupDone: boolean;
  role: Role;
  deviceId: string;
  deviceName: string;
  personName: string;
  server: string;
  topic: string;
  token: string;
  language: 'en' | 'hi';
  a11y: {
    textScale: number;
    contrast: 'standard' | 'high';
    reduceMotion: boolean;
    speech: boolean;
    haptics: boolean;
    torch: boolean;
  };
  input: {
    mode: InputMode;
    scanMs: number;
    dwellMs: number;
    debounceMs: number;
    holdMs: number;
    confirmSec: number;
  };
  needs: string[];
  ladder: EscalationStep[];
  smsNumbers: string[];
  sounds: {
    enabled: Record<string, boolean>;
    sensitivity: number;
    relayUrgent: boolean;
    cookerTarget: number;
  };
  customSounds: CustomSound[];
  night: {
    caregiverName: string;
    message: string;
    voiceClip: string;
    from: string;
    to: string;
  };
  alarm: { variant: AlarmVariant | 'ab'; volume: number };
}

export interface DeviceSeen {
  deviceId: string;
  from: string;
  role: Role;
  lastSeen: number;
  battery?: number;
  mains?: boolean;
}
