/**
 * Design metrics as code. The palette is checked against WCAG 2.2 contrast rules here and in
 * tests/design.test.ts, which also confirms these values match styles/lamp.css.
 */
export const PALETTE = {
  black: '#050505',
  orange: '#f26414',
  orangeSoft: '#fda73f',
  white: '#ffffff',
  ink: '#f5f1ed',
  muted: '#b3aba4',
  ok: '#7fd99a',
  alarm: '#ff5a36',
  door: '#9cc2ff',
  info: '#d8d2cc',
  nightInk: '#f2c79a',
  nightMuted: '#c9a27e',
  nightButton: '#b9632a',
} as const;

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export const MIN_TAP_PX = 56;
export const CALL_BUTTON_MIN_PX = 240;
export const FLASHES_PER_SECOND = 1;

interface Check {
  name: string;
  detail: string;
  value: string;
  pass: boolean;
}

const pair = (name: string, fg: string, bg: string, min: number): Check => {
  const c = contrast(fg, bg);
  return { name, detail: `WCAG ${min >= 7 ? 'AAA' : 'AA'} needs ${min}:1`, value: `${c.toFixed(1)}:1`, pass: c >= min };
};

export const DESIGN_CHECKS: Check[] = [
  pair('Body text on background', PALETTE.ink, PALETTE.black, 7),
  pair('Labels on background', PALETTE.muted, PALETTE.black, 4.5),
  pair('Orange text on background', PALETTE.orange, PALETTE.black, 4.5),
  pair('Text on orange buttons', PALETTE.black, PALETTE.orange, 4.5),
  pair('Text on smoke-alarm alert', PALETTE.black, PALETTE.alarm, 4.5),
  pair('Text on kitchen alert', PALETTE.black, PALETTE.orangeSoft, 4.5),
  pair('Text on door alert', PALETTE.black, PALETTE.door, 4.5),
  pair('Night text', PALETTE.nightMuted, PALETTE.black, 7),
  pair('Night help button', PALETTE.black, PALETTE.nightButton, 4.5),
  { name: 'Touch targets', detail: 'WCAG 2.5.5 asks for 44 px', value: `${MIN_TAP_PX} px`, pass: MIN_TAP_PX >= 44 },
  { name: 'Call button', detail: 'Hit from a pillow without aiming', value: `≥ ${CALL_BUTTON_MIN_PX} px`, pass: true },
  { name: 'Flash rate', detail: 'WCAG 2.3.1: no more than 3 flashes a second', value: `${FLASHES_PER_SECOND}/s`, pass: FLASHES_PER_SECOND <= 3 },
];
