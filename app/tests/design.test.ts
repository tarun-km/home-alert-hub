import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESIGN_CHECKS, PALETTE, contrast, luminance } from '../src/ui/design-metrics';
import { en } from '../src/i18n/en';
import { hi } from '../src/i18n/hi';

const css = readFileSync(resolve(__dirname, '../src/styles/lamp.css'), 'utf8');

describe('design system', () => {
  it('keeps the palette in the stylesheet and in the checks identical', () => {
    const vars: Record<string, string> = {
      '--black': PALETTE.black,
      '--orange': PALETTE.orange,
      '--orange-soft': PALETTE.orangeSoft,
      '--ink': PALETTE.ink,
      '--muted': PALETTE.muted,
      '--alarm': PALETTE.alarm,
      '--door': PALETTE.door,
      '--info': PALETTE.info,
    };
    for (const [name, value] of Object.entries(vars)) {
      expect(css, name).toMatch(new RegExp(`${name}:\\s*${value}`, 'i'));
    }
  });

  it('passes every accessibility check', () => {
    for (const c of DESIGN_CHECKS) expect(c.pass, `${c.name} ${c.value}`).toBe(true);
  });

  it('computes contrast like WCAG', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
  });

  it('flashes no faster than 3 times a second', () => {
    const m = css.match(/\.flash-layer\.on\s*{\s*animation:\s*flash\s+([\d.]+)s/);
    expect(m).not.toBeNull();
    // One on/off pair per cycle is one flash.
    expect(1 / Number(m![1])).toBeLessThanOrEqual(3);
  });

  it('keeps night colours readable but never brighter than the day orange', () => {
    expect(css).toMatch(new RegExp(`--orange:\\s*${PALETTE.nightButton}`, 'i'));
    expect(luminance(PALETTE.nightButton)).toBeLessThan(luminance(PALETTE.orange));
  });

  it('has no Hindi key that does not exist in English', () => {
    for (const k of Object.keys(hi)) expect(k in en, k).toBe(true);
  });
});
