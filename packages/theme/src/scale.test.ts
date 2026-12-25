// The scale's parity test (docs/redesign/WASH.md 3 and 5): packages/chrome/src/tokens.css
// is parsed and every number scale.ts states as data is asserted against the CSS, the pattern of
// tokens.test.ts over sheet.css.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { customProperties, declarationsOf, parseCss } from './css.ts';
import type { CssRule } from './css.ts';
import {
  DENSITY,
  LAYERS,
  LAYER_NAMES,
  LOCAL_Z_LIMIT,
  MOTION,
  MOTION_TOKENS,
  RADII,
  REDUCED_MOTION_TOKENS,
  RADIUS_TOKENS,
  ROUNDNESS,
  bounceStops,
  isLayerName,
  layerProperty,
  plateSlideMs,
  springAt,
  springCss,
  springRate,
  springSlopeAt,
  springStops,
} from './scale.ts';

const tokensCss = readFileSync(new URL('../../chrome/src/tokens.css', import.meta.url), 'utf8');
const rules = parseCss(tokensCss);
/** The rules outside every at-rule: the values the page reads when no media query applies. */
const plain: CssRule[] = rules.filter((rule) => rule.media === undefined);
const root = customProperties(plain, ':root');

describe('LAYERS agree with tokens.css', () => {
  it('declares one --ts-layer-<name> on :root per layer, with the scale value', () => {
    for (const name of LAYER_NAMES)
      expect(root[layerProperty(name).slice(2)], layerProperty(name)).toBe(String(LAYERS[name]));
    const declared = Object.keys(root).filter((key) => key.startsWith('ts-layer-'));
    expect(declared.sort()).toEqual(LAYER_NAMES.map((name) => `ts-layer-${name}`).sort());
  });

  it('orders the ten layers bottom to top with distinct values, the stage alone under the local limit', () => {
    expect(LAYER_NAMES).toEqual([
      'stage',
      'docked',
      'bar',
      'show',
      'dialog',
      'popover',
      'toast',
      'tooltip',
      'preview',
      'skip',
    ]);
    const values = LAYER_NAMES.map((name) => LAYERS[name]);
    expect(new Set(values).size).toBe(values.length);
    for (let i = 1; i < values.length; i += 1)
      expect(values[i]).toBeGreaterThan(values[i - 1] ?? 0);
    expect(LAYERS.stage).toBeLessThan(LOCAL_Z_LIMIT);
    for (const name of LAYER_NAMES.filter((each) => each !== 'stage'))
      expect(LAYERS[name], name).toBeGreaterThanOrEqual(LOCAL_Z_LIMIT);
    expect(isLayerName('popover')).toBe(true);
    expect(isLayerName('modal')).toBe(false);
    expect(Object.isFrozen(LAYERS)).toBe(true);
  });

  it('keeps the reasons of DESIGN.md 2.2: popover over dialog, toast over both, tooltip over toast, show under dialog, bar under show', () => {
    expect(LAYERS.popover).toBeGreaterThan(LAYERS.dialog);
    expect(LAYERS.toast).toBeGreaterThan(LAYERS.popover);
    expect(LAYERS.tooltip).toBeGreaterThan(LAYERS.toast);
    expect(LAYERS.show).toBeLessThan(LAYERS.dialog);
    expect(LAYERS.bar).toBeLessThan(LAYERS.show);
  });
});

describe('RADII agree with tokens.css', () => {
  it('declares every rung with a token as its px times the corner setting', () => {
    for (const [rung, token] of Object.entries(RADIUS_TOKENS))
      expect(root[token.slice(2)], token).toBe(
        `calc(${String(RADII[rung as keyof typeof RADIUS_TOKENS])}px * var(--ts-round))`,
      );
    expect(root['ts-round']).toBe(String(ROUNDNESS.round));
    expect(RADII.chip).toBeLessThan(RADII.control);
    expect(RADII.control).toBeLessThan(RADII.plate);
    expect(RADII.plate).toBeLessThan(RADII.window);
  });

  it('declares both sizes, and gives Compact to a mouse and a wide window alone', () => {
    expect(root['pt-ctl-h']).toBe(`${DENSITY.comfortable.control}px`);
    expect(root['pt-fs']).toBe(`calc(${DENSITY.comfortable.text}px * var(--ts-text))`);
    const compact = customProperties(
      rules.filter((rule) => rule.media === '@media (pointer: fine) and (min-width: 721px)'),
      ":root[data-ui-size='compact']",
    );
    expect(compact['pt-ctl-h']).toBe(`${DENSITY.compact.control}px`);
    expect(compact['pt-fs']).toBe(`calc(${DENSITY.compact.text}px * var(--ts-text))`);
  });

  it('draws surfaces and controls with tone, corner and lift and no line', () => {
    for (const [selector, corner] of [
      ['.pt-float', 'var(--pt-radius-md)'],
      ['.pt-window', 'var(--pt-radius-lg)'],
    ] as const) {
      const plate = declarationsOf(plain, selector);
      expect(plate['border-radius']).toBe(corner);
      expect(plate.background).toBe('var(--pt-paper)');
      expect(plate['box-shadow']).toBe('var(--pt-lift)');
      expect(plate.border).toBeUndefined();
    }
    expect(declarationsOf(plain, '.pt-ib')['border-radius']).toBe('var(--pt-radius-pill)');
    expect(declarationsOf(plain, '.pt-ib').border).toBe('0');
    expect(tokensCss).not.toMatch(/border(-\w+)?:\s*[\d.]+px/);
  });

  it('resets the browser popover styles at zero specificity', () => {
    const reset = declarationsOf(plain, ':where([popover])');
    expect(reset).toMatchObject({
      inset: 'auto',
      margin: '0',
      padding: '0',
      border: '0',
      background: 'none',
      color: 'inherit',
      overflow: 'visible',
    });
  });
});

describe('the numerals token', () => {
  it('declares --pt-numerals and the .pt-num class over it, with the slashed zero on codes', () => {
    expect(root['pt-numerals']).toBe('tabular-nums');
    expect(declarationsOf(plain, ':root .pt-num')['font-variant-numeric']).toBe(
      'var(--pt-numerals)',
    );
    expect(declarationsOf(plain, ":root .pt-num[data-num='code']")['font-variant-numeric']).toBe(
      'tabular-nums slashed-zero',
    );
    expect(declarationsOf(plain, '.pt-kbd')['font-variant-numeric']).toBe('var(--pt-numerals)');
  });
});

describe('scrolling', () => {
  it('draws no scrollbar and fades an edge only where a scroll timeline drives it', () => {
    expect(declarationsOf(plain, '*')['scrollbar-width']).toBe('none');
    expect(declarationsOf(plain, '::-webkit-scrollbar').display).toBe('none');
    expect(declarationsOf(plain, '.pt-scroll')['overflow-y']).toBe('auto');
    const timeline = rules.filter(
      (rule) => rule.media === '@supports (animation-timeline: scroll())',
    );
    expect(declarationsOf(timeline, '.pt-scroll')['animation-timeline']).toBe('scroll(self)');
    expect(declarationsOf(plain, '.pt-scroll')['mask-image']).toBeUndefined();
  });
});

describe('MOTION agrees with tokens.css (WASH.md 5)', () => {
  const reduced = customProperties(
    rules.filter((rule) => rule.media === '@media (prefers-reduced-motion: reduce)'),
    ':root',
  );
  const preference = customProperties(plain, ':root[data-reduce-motion]');

  it('declares every motion token on :root with the scale value', () => {
    /* the formatter wraps the spring's long list; read it as one line */
    const flat = (value: string | undefined) =>
      value?.replace(/\s+/g, ' ').replace(/\(\s/g, '(').replace(/\s\)/g, ')');
    for (const [name, value] of Object.entries(MOTION_TOKENS))
      expect(flat(root[name.slice(2)]), name).toBe(value);
    const durations = Object.keys(root).filter((key) => key.startsWith('pt-dur-'));
    expect(durations.sort()).toEqual(
      Object.keys(MOTION_TOKENS)
        .filter((name) => name.startsWith('--pt-dur-'))
        .map((name) => name.slice(2))
        .sort(),
    );
  });

  it('zeroes every duration and distance in both reduced motion blocks', () => {
    for (const block of [reduced, preference])
      for (const [name, value] of Object.entries(REDUCED_MOTION_TOKENS))
        expect(block[name.slice(2)], name).toBe(value);
    for (const name of Object.keys(MOTION_TOKENS).filter((each) => each.startsWith('--pt-dur-')))
      expect(REDUCED_MOTION_TOKENS[name], name).toBe('0ms');
  });

  it('samples a critically damped spring that never passes its end', () => {
    const stops = springStops();
    expect(stops).toHaveLength(MOTION.springStops);
    expect(stops[0]).toBe(0);
    expect(stops[stops.length - 1]).toBe(1);
    for (let i = 1; i < stops.length; i += 1) {
      expect(stops[i]).toBeGreaterThan(stops[i - 1] ?? 0);
      expect(stops[i]).toBeLessThanOrEqual(1);
    }
    /* 0.1 % from rest one stop before its end: the spring is done, not cut */
    expect(stops[stops.length - 2]).toBeGreaterThan(0.998);
    expect(springCss()).toMatch(/^linear\(0, /);
  });

  it('samples an arriving spring that passes its end once, by 2 %, and settles', () => {
    const stops = bounceStops();
    expect(stops).toHaveLength(MOTION.springStops);
    expect(Math.max(...stops)).toBeGreaterThan(1.01);
    expect(Math.max(...stops)).toBeLessThan(1.03);
    expect(stops[stops.length - 1]).toBe(1);
  });

  it('launches the spring: no launch is --pt-spring, a launch starts steeper, a negative one turns back', () => {
    /* the stationary pointer's curve is the token tokens.css declares */
    expect(springCss(0)).toBe(MOTION_TOKENS['--pt-spring']);
    expect(springStops(0)).toEqual(springStops());
    const w = springRate();
    expect(springAt(1)).toBeGreaterThan(0.998);
    expect(springSlopeAt(0, 3)).toBeCloseTo(3, 10);
    /* a launch toward the end: ahead of the rest curve at every stop, never past the end */
    const fast = springStops(w);
    const rest = springStops();
    for (let i = 1; i < fast.length - 1; i += 1) {
      expect(fast[i]).toBeGreaterThan(rest[i] ?? 0);
      expect(fast[i]).toBeLessThanOrEqual(1);
    }
    /* a negative launch first goes on the other way, then lands */
    const back = springStops(-w);
    expect(back[1]).toBeLessThan(0);
    expect(Math.min(...back)).toBeGreaterThan(-0.25);
    expect(back[back.length - 2]).toBeGreaterThan(0.99);
    expect(springCss(-w)).toMatch(/^linear\(0, -0\.\d+, /);
  });

  it('keeps exits shorter than entries and the plate slide within its bounds', () => {
    expect(MOTION.outMs).toBeLessThan(MOTION.inMs);
    expect(MOTION.viewOutMs).toBeLessThan(MOTION.viewInMs);
    expect(MOTION.inMs).toBeLessThanOrEqual(300);
    expect(MOTION.outMs).toBeLessThanOrEqual(120);
    expect(plateSlideMs(0)).toBe(MOTION.plate.baseMs);
    expect(plateSlideMs(100)).toBeGreaterThan(MOTION.plate.baseMs);
    expect(plateSlideMs(10_000)).toBe(MOTION.plate.maxMs);
    expect(MOTION.press).toBeLessThan(MOTION.pressSmall);
    expect(MOTION.press).toBeGreaterThanOrEqual(0.92);
  });
});
