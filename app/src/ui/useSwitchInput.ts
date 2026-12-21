/**
 * One input hook for every way a person might choose: touch, one switch, scanning,
 * two switches, or dwell (eye gaze / head pointer). Items are marked in the DOM with
 * data-scan-id; elements with data-noscan (settings, metrics) are never triggered by switches,
 * so a switch press can never open settings by accident.
 */
import { useEffect, useRef, useState } from 'react';
import { Dwell, PressFilter, Scanner } from '../core/scanning';
import type { InputMode } from '../core/types';

const PICK_KEYS = new Set(['Enter', 'NumpadEnter', '2', 'Numpad2', 'F2']);

export interface SwitchInputOptions {
  mode: InputMode;
  items: string[];
  onPick: (id: string) => void;
  /** Called on the first press of a choice, to measure how long a call takes. */
  onFirstPress?: () => void;
  scanMs: number;
  dwellMs: number;
  debounceMs: number;
  holdMs: number;
  enabled?: boolean;
}

export interface SwitchInputState {
  focused: string | null;
  holdProgress: number;
  dwellProgress: number;
  lastKey: string | null;
}

export function useSwitchInput(o: SwitchInputOptions): SwitchInputState {
  const opts = useRef(o);
  opts.current = o;
  const filter = useRef(new PressFilter({ debounceMs: o.debounceMs, holdMs: o.holdMs }));
  const scanner = useRef(new Scanner(Math.max(1, o.items.length)));
  const dwell = useRef(new Dwell(o.dwellMs));
  const [state, setState] = useState<SwitchInputState>({ focused: null, holdProgress: 0, dwellProgress: 0, lastKey: null });

  filter.current.update({ debounceMs: o.debounceMs, holdMs: o.holdMs });
  dwell.current.setDwell(o.dwellMs);

  const itemsKey = o.items.join(',');
  useEffect(() => {
    scanner.current.setCount(Math.max(1, o.items.length));
    scanner.current.reset();
    setState((s) => ({ ...s, focused: o.mode === 'scan' || o.mode === 'step' ? o.items[0] ?? null : null }));
  }, [itemsKey, o.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scan timer.
  useEffect(() => {
    if (o.mode !== 'scan' || o.enabled === false) return;
    const h = setInterval(() => {
      const st = scanner.current.tick();
      setState((s) => ({ ...s, focused: opts.current.items[st.index] ?? null }));
    }, Math.max(400, o.scanMs));
    return () => clearInterval(h);
  }, [o.mode, o.scanMs, o.enabled, itemsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (o.enabled === false) return;
    const firstPressAt = { v: 0 };

    const press = (kind: 'pick' | 'step') => {
      const cur = opts.current;
      if (!firstPressAt.v || Date.now() - firstPressAt.v > 15000) {
        firstPressAt.v = Date.now();
        cur.onFirstPress?.();
      }
      if (cur.mode === 'direct' || cur.mode === 'touch' || cur.mode === 'dwell') {
        if (cur.items[0]) cur.onPick(cur.items[0]);
        firstPressAt.v = 0;
        return;
      }
      if (cur.mode === 'step' && kind === 'step') {
        const st = scanner.current.step();
        setState((s) => ({ ...s, focused: cur.items[st.index] ?? null }));
        return;
      }
      const picked = cur.items[scanner.current.pick()];
      setState((s) => ({ ...s, focused: cur.items[0] ?? null }));
      if (picked) cur.onPick(picked);
      firstPressAt.v = 0;
    };

    const isTextField = (el: EventTarget | null) =>
      el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');

    const onKeyDown = (e: KeyboardEvent) => {
      const cur = opts.current;
      if (cur.mode === 'touch' || isTextField(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') return;
      e.preventDefault();
      setState((s) => ({ ...s, lastKey: e.key === ' ' ? 'Space' : e.key }));
      if (filter.current.down(Date.now())) press(cur.mode === 'step' && !PICK_KEYS.has(e.key) ? 'step' : 'pick');
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const cur = opts.current;
      if (cur.mode === 'touch' || isTextField(e.target)) return;
      if (filter.current.up(Date.now())) press(cur.mode === 'step' && !PICK_KEYS.has(e.key) ? 'step' : 'pick');
    };

    // In direct and scan modes the whole screen is a switch: many switch interfaces send a click.
    const onPointerDown = (e: PointerEvent) => {
      const cur = opts.current;
      if (cur.mode !== 'direct' && cur.mode !== 'scan') return;
      if ((e.target as HTMLElement)?.closest('[data-noscan]')) return;
      e.preventDefault();
      if (filter.current.down(Date.now())) press('pick');
    };
    const onPointerUp = (e: PointerEvent) => {
      const cur = opts.current;
      if (cur.mode !== 'direct' && cur.mode !== 'scan') return;
      if ((e.target as HTMLElement)?.closest('[data-noscan]')) return;
      if (filter.current.up(Date.now())) press('pick');
    };

    const onPointerMove = (e: PointerEvent) => {
      if (opts.current.mode !== 'dwell') return;
      const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-scan-id]') as HTMLElement | null;
      const id = el?.dataset.scanId ?? null;
      const done = dwell.current.over(id, Date.now());
      setState((s) => ({ ...s, focused: id }));
      if (done) opts.current.onPick(done);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointermove', onPointerMove);

    // Animate hold and dwell rings.
    let raf = 0;
    const loop = () => {
      const now = Date.now();
      const hp = filter.current.holdProgress(now);
      if (opts.current.mode === 'dwell') {
        const done = dwell.current.over(dwell.current.current, now);
        if (done) opts.current.onPick(done);
      }
      const dp = opts.current.mode === 'dwell' ? dwell.current.progress(now) : 0;
      setState((s) => (Math.abs(s.holdProgress - hp) > 0.01 || Math.abs(s.dwellProgress - dp) > 0.01 ? { ...s, holdProgress: hp, dwellProgress: dp } : s));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointermove', onPointerMove);
      cancelAnimationFrame(raf);
    };
  }, [o.enabled]);

  return state;
}
