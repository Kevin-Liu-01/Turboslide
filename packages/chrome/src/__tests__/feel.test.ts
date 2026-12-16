// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MOTION, springCss, springRate, springStops } from '@turboslide/theme/scale';

import {
  POINTER_FOCUS_ATTRIBUTE,
  PRESS_ATTRIBUTE,
  finishUnder,
  installFeel,
  pressKind,
  pressTarget,
} from '../feel';
import {
  PLATED_ATTRIBUTE,
  enterBox,
  gapBetween,
  insetOf,
  plateElement,
  plateItem,
  plateLaunch,
  slideCentre,
  slideVelocity,
} from '../hover-plate';
import type { PlateBox, Slide } from '../hover-plate';

// The kit's document layer (docs/REBUILD.md 2.2, 2.3, G6 and R4): the press on pointerdown, the
// finish under the pointer, the keyboard-only rings and the hover plate.

function rect(x: number, y: number, w: number, h: number): DOMRect {
  return {
    x,
    y,
    left: x,
    top: y,
    width: w,
    height: h,
    right: x + w,
    bottom: y + h,
    toJSON: () => ({}),
  };
}

function place(element: HTMLElement, x: number, y: number, w: number, h: number): void {
  element.getBoundingClientRect = () => rect(x, y, w, h);
  Object.defineProperty(element, 'offsetWidth', { configurable: true, value: w });
  Object.defineProperty(element, 'offsetHeight', { configurable: true, value: h });
}

function pointer(type: string, target: Element, init: PointerEventInit = {}): void {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, button: 0, pointerType: 'mouse', ...init }),
  );
}

let uninstall: (() => void) | null = null;

beforeEach(() => {
  document.body.innerHTML = '';
  uninstall = installFeel();
});

afterEach(() => {
  uninstall?.();
  uninstall = null;
});

describe('the press (docs/REBUILD.md 2.3)', () => {
  it('presses a control and leaves a disabled one, a draggable card, a slide and a surface', () => {
    document.body.innerHTML = `
      <button id="key"><svg id="glyph"></svg></button>
      <button id="off" disabled>Off</button>
      <a id="card" href="/x" draggable="true">Card</a>
      <div class="ts-sheet"><button id="on-slide">x</button></div>
      <button id="wide">Wide</button>`;
    const byId = (id: string) => document.getElementById(id) as HTMLElement;
    place(byId('key'), 0, 0, 32, 32);
    place(byId('wide'), 0, 0, 900, 40);
    expect(pressTarget(byId('glyph'))).toBe(byId('key'));
    expect(pressTarget(byId('off'))).toBeNull();
    expect(pressTarget(byId('card'))).toBeNull();
    expect(pressTarget(byId('on-slide'))).toBeNull();
    expect(pressTarget(byId('wide'))).toBeNull();
  });

  it('sets the press on pointerdown in the same task and releases it on pointerup', () => {
    document.body.innerHTML = `<button id="key">Key</button>
      <div role="menu"><div role="menuitem" id="row" tabindex="-1">Row</div></div>`;
    const key = document.getElementById('key') as HTMLElement;
    const row = document.getElementById('row') as HTMLElement;
    place(key, 0, 0, 32, 32);
    place(row, 0, 40, 200, 28);
    pointer('pointerdown', key);
    expect(key.getAttribute(PRESS_ATTRIBUTE)).toBe('');
    pointer('pointerup', key);
    expect(key.hasAttribute(PRESS_ATTRIBUTE)).toBe(false);
    pointer('pointerdown', row);
    expect(row.getAttribute(PRESS_ATTRIBUTE)).toBe('small');
    expect(pressKind(row)).toBe('small');
    window.dispatchEvent(new Event('blur'));
    expect(row.hasAttribute(PRESS_ATTRIBUTE)).toBe(false);
  });

  it('takes no press from a secondary button', () => {
    document.body.innerHTML = `<button id="key">Key</button>`;
    const key = document.getElementById('key') as HTMLElement;
    place(key, 0, 0, 32, 32);
    pointer('pointerdown', key, { button: 2 });
    expect(key.hasAttribute(PRESS_ATTRIBUTE)).toBe(false);
  });
});

describe('the finish under the pointer (docs/REBUILD.md 2.2)', () => {
  it('finishes the running animations of the target and its ancestors, never a loop', () => {
    document.body.innerHTML = `<div id="menu"><button id="row">Row</button></div>`;
    const menu = document.getElementById('menu') as HTMLElement;
    const row = document.getElementById('row') as HTMLElement;
    const grow = {
      playState: 'running',
      finish: vi.fn(),
      effect: { getComputedTiming: () => ({ iterations: 1 }) },
    };
    const loop = {
      playState: 'running',
      finish: vi.fn(),
      effect: { getComputedTiming: () => ({ iterations: Infinity }) },
    };
    menu.getAnimations = () => [grow, loop] as unknown as Animation[];
    row.getAnimations = () => [];
    finishUnder(row);
    expect(grow.finish).toHaveBeenCalledTimes(1);
    expect(loop.finish).not.toHaveBeenCalled();
  });
});

describe('rings for keyboard users only (docs/REBUILD.md R4)', () => {
  it('marks a control a pointer focused, clears it on Tab, and never marks a text field', () => {
    document.body.innerHTML = `<button id="key">Key</button><input id="field" />`;
    const key = document.getElementById('key') as HTMLElement;
    const field = document.getElementById('field') as HTMLInputElement;
    place(key, 0, 0, 32, 32);
    pointer('pointerdown', key);
    key.focus();
    expect(key.hasAttribute(POINTER_FOCUS_ATTRIBUTE)).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
    expect(key.hasAttribute(POINTER_FOCUS_ATTRIBUTE)).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(key.hasAttribute(POINTER_FOCUS_ATTRIBUTE)).toBe(false);
    pointer('pointerdown', field);
    field.focus();
    expect(field.hasAttribute(POINTER_FOCUS_ATTRIBUTE)).toBe(false);
  });
});

describe('the hover plate (docs/REBUILD.md G6)', () => {
  const box = (x: number, y: number, w = 32, h = 32): PlateBox => ({ x, y, w, h, radius: '6px' });

  it('measures the gap a slide crosses and writes the clip of a box', () => {
    expect(gapBetween(box(0, 0), box(36, 0))).toBe(4);
    expect(gapBetween(box(0, 0), box(10, 0))).toBe(0);
    expect(gapBetween(box(0, 0), box(0, 100))).toBe(68);
    expect(insetOf(box(10, 4), 200, 40)).toBe('inset(4px 158px 4px 10px round 6px)');
  });

  it('enters smaller and from behind the pointer, and centred for the keyboard', () => {
    const still = enterBox(box(100, 0, 100, 40), null);
    expect(still.w).toBeCloseTo(100 * MOTION.plate.enterScale);
    expect(still.x + still.w / 2).toBeCloseTo(150);
    const fromLeft = enterBox(box(100, 0, 100, 40), { dx: 10, dy: 0 });
    expect(fromLeft.x + fromLeft.w / 2).toBeCloseTo(150 - MOTION.plate.enterBack);
  });

  it('finds the group of a control and leaves a picker floating inside it alone', () => {
    document.body.innerHTML = `
      <div role="toolbar" id="bar">
        <button id="a">A</button><button id="off" disabled>Off</button>
        <div popover="manual" id="picker"><button id="inner">In</button></div>
      </div>
      <button id="loose">Loose</button>`;
    const byId = (id: string) => document.getElementById(id) as HTMLElement;
    expect(plateItem(byId('a'))?.group).toBe(byId('bar'));
    expect(plateItem(byId('off'))).toBeNull();
    expect(plateItem(byId('inner'))).toBeNull();
    expect(plateItem(byId('loose'))).toBeNull();
  });

  it('gives a toolbar one plate on the first hover, moves it, and drops it when the pointer leaves', () => {
    document.body.innerHTML = `
      <div role="toolbar" id="bar"><button id="a">A</button><button id="b">B</button></div>
      <main id="away">Away</main>`;
    const bar = document.getElementById('bar') as HTMLElement;
    const a = document.getElementById('a') as HTMLElement;
    const b = document.getElementById('b') as HTMLElement;
    place(bar, 0, 0, 200, 40);
    place(a, 4, 4, 32, 32);
    place(b, 40, 4, 32, 32);
    Object.defineProperty(bar, 'scrollWidth', { configurable: true, value: 200 });
    Object.defineProperty(bar, 'scrollHeight', { configurable: true, value: 40 });
    expect(plateElement(bar)).toBeNull();
    pointer('pointerover', a);
    const plate = plateElement(bar);
    expect(plate).not.toBeNull();
    expect(bar.hasAttribute(PLATED_ATTRIBUTE)).toBe(true);
    expect(bar.querySelectorAll('.pt-hover-plate')).toHaveLength(1);
    expect(plate?.style.clipPath).toBe('inset(4px 164px 4px 4px round 0px)');
    expect(plate?.style.opacity).toBe('1');
    pointer('pointerover', b);
    expect(plate?.style.clipPath).toBe('inset(4px 128px 4px 40px round 0px)');
    expect(bar.querySelectorAll('.pt-hover-plate')).toHaveLength(1);
    pointer('pointerout', b, { relatedTarget: document.getElementById('away') });
    expect(plate?.style.opacity).toBe('0');
  });

  it('keeps the plate across a gap beside a control the pointer skipped, and drops it clear of every control', () => {
    document.body.innerHTML = `
      <div role="toolbar" id="bar"><button id="a">A</button><button id="b">B</button><button id="c">C</button><span id="gap"></span></div>`;
    const bar = document.getElementById('bar') as HTMLElement;
    const a = document.getElementById('a') as HTMLElement;
    const gap = document.getElementById('gap') as HTMLElement;
    place(bar, 0, 0, 400, 40);
    place(a, 4, 4, 32, 32);
    place(document.getElementById('b') as HTMLElement, 40, 4, 32, 32);
    place(document.getElementById('c') as HTMLElement, 76, 4, 32, 32);
    Object.defineProperty(bar, 'scrollWidth', { configurable: true, value: 400 });
    Object.defineProperty(bar, 'scrollHeight', { configurable: true, value: 40 });
    pointer('pointerover', a);
    const plate = plateElement(bar);
    /* a flick sample in the gap past C, 36 px from A but 2 px from C: the plate stays */
    pointer('pointermove', gap, { clientX: 110, clientY: 20 });
    expect(plate?.style.opacity).toBe('1');
    /* resting 40 px past C, clear of every control: the plate leaves */
    pointer('pointermove', gap, { clientX: 148, clientY: 20 });
    expect(plate?.style.opacity).toBe('0');
  });

  it('gives the plate to the input that marked a control last: the pointer after a keyboard focus, then the keyboard again', () => {
    document.body.innerHTML = `
      <div role="toolbar" id="bar"><button id="a">A</button><button id="b">B</button><button id="c">C</button></div>`;
    const bar = document.getElementById('bar') as HTMLElement;
    const a = document.getElementById('a') as HTMLElement;
    const b = document.getElementById('b') as HTMLElement;
    const c = document.getElementById('c') as HTMLElement;
    place(bar, 0, 0, 200, 40);
    place(a, 4, 4, 32, 32);
    place(b, 40, 4, 32, 32);
    place(c, 76, 4, 32, 32);
    Object.defineProperty(bar, 'scrollWidth', { configurable: true, value: 200 });
    Object.defineProperty(bar, 'scrollHeight', { configurable: true, value: 40 });
    /* the keyboard reaches A: no pointer-focus mark, so the focus is the keyboard's */
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    a.focus();
    const plate = plateElement(bar);
    expect(plate?.style.clipPath).toBe('inset(4px 164px 4px 4px round 0px)');
    /* the pointer then crosses B: the plate follows it while A keeps the focus */
    pointer('pointerover', b);
    expect(document.activeElement).toBe(a);
    expect(plate?.style.clipPath).toBe('inset(4px 128px 4px 40px round 0px)');
    /* the keyboard moves on to C: the plate goes with it */
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    c.focus();
    expect(plate?.style.clipPath).toBe('inset(4px 92px 4px 76px round 0px)');
  });

  it('never moves for a touch', () => {
    document.body.innerHTML = `<div role="toolbar" id="bar"><button id="a">A</button></div>`;
    const bar = document.getElementById('bar') as HTMLElement;
    pointer('pointerover', document.getElementById('a') as HTMLElement, { pointerType: 'touch' });
    expect(plateElement(bar)).toBeNull();
  });
});

describe("the hover plate carries the pointer's momentum (Recordly sliding-highlight, re-typed)", () => {
  const still = { x: 0, y: 0 };
  /* five toolbar keys 40 px apart: the next one is 40 px to the right */
  const right = { x: 40, y: 0 };

  it("launches nothing for a pointer at rest, so the slide runs today's curve", () => {
    const launch = plateLaunch({ displacement: right, durationMs: 128, pointer: still });
    expect(launch).toBe(0);
    expect(springCss(launch)).toBe(springCss());
  });

  it('starts steeper for a fast pointer toward the target, not for one moving away, and caps an enter lower', () => {
    const w = springRate();
    const slow = plateLaunch({ displacement: right, durationMs: 128, pointer: { x: 0.1, y: 0 } });
    const fast = plateLaunch({ displacement: right, durationMs: 128, pointer: { x: 4, y: 0.5 } });
    expect(slow).toBeCloseTo((0.1 * 40 * 128) / 1600, 10);
    expect(fast).toBeGreaterThan(slow);
    expect(fast).toBe(w * MOTION.plate.launchCap);
    expect(springStops(fast)[1]).toBeGreaterThan(springStops()[1] ?? 0);
    /* only motion toward the target counts: a pointer moving away launches nothing */
    expect(plateLaunch({ displacement: right, durationMs: 128, pointer: { x: -2, y: 0 } })).toBe(0);
    /* across the path, nothing either */
    expect(plateLaunch({ displacement: right, durationMs: 128, pointer: { x: 0, y: 3 } })).toBe(0);
    const enter = plateLaunch({
      displacement: { x: 4, y: 0 },
      durationMs: MOTION.inMs,
      pointer: { x: 2, y: 0 },
      entering: true,
    });
    expect(enter).toBe(w * MOTION.plate.enterLaunchCap);
    expect(enter).toBeLessThan(fast);
  });

  it("carries a running slide's momentum, so a quick reversal goes on along the old path first", () => {
    /* a slide 40 px to the right, a fifth of the way through, turned back to where it started */
    const slide: Slide = { from: { x: 20, y: 16 }, to: { x: 60, y: 16 }, duration: 128, launch: 0 };
    const elapsed = 128 * 0.2;
    const here = slideCentre(slide, elapsed);
    expect(here.x).toBeGreaterThan(20);
    expect(here.x).toBeLessThan(60);
    const carried = slideVelocity(slide, elapsed);
    expect(carried.x).toBeGreaterThan(0);
    const back = plateLaunch({
      displacement: { x: 20 - here.x, y: 0 },
      durationMs: 128,
      pointer: { x: -3, y: 0 },
      carried,
    });
    /* the pointer's own reversal does not count while the spring still runs: its momentum does */
    expect(back).toBeLessThan(0);
    expect(back).toBeGreaterThanOrEqual(-springRate());
    const stops = springStops(back);
    expect(stops[1]).toBeLessThan(0);
    expect(stops[stops.length - 1]).toBe(1);
    /* the same turn from a slide that has ended starts from rest */
    expect(
      plateLaunch({
        displacement: { x: -40, y: 0 },
        durationMs: 128,
        pointer: still,
        carried: null,
      }),
    ).toBe(0);
  });
});
