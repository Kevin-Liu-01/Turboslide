// The interface's colour (docs/redesign/WASH.md 2): the generated block of tokens.css declares every
// token of palette.ts in both appearances, every pair of PAIRS holds its WCAG 2.2 floor in the room
// with no deck and in ninety six others round the hue circle, the ramps keep the seeds at step 9,
// and the General Translation theme's sheet keeps the deck's values. colorjs.io measures here.
import { readFileSync } from 'node:fs';

import Color from 'colorjs.io';
import { describe, expect, it } from 'vitest';

import { RAMPS, PAIR_READINGS, TOKEN_VALUES } from './colors.generated.ts';
import { customProperties, parseCss } from './css.ts';
import {
  APPEARANCES,
  CHROME_TOKENS,
  GENERATED_END,
  GENERATED_START,
  HUES,
  PAIRS,
  ROOM,
  ROOM_SAMPLES,
  SEEDS,
  SURFACE_SELECTORS,
} from './palette.ts';
import { TOKENS } from './tokens.ts';

const tokensCss = readFileSync(new URL('../../chrome/src/tokens.css', import.meta.url), 'utf8');
const block = tokensCss.slice(
  tokensCss.indexOf(GENERATED_START),
  tokensCss.indexOf(GENERATED_END) + GENERATED_END.length,
);
const rules = parseCss(block);
const declared = {
  light: customProperties(rules, ':root'),
  dark: customProperties(rules, ":root[data-theme='dark']"),
};
const surface = {
  light: customProperties(rules, '.pt-surface'),
  dark: customProperties(rules, ":root[data-theme='dark'] .pt-surface"),
};
const overlay = {
  light: customProperties(rules, ".ts-overlay[data-theme='light']"),
  dark: customProperties(rules, ".ts-overlay[data-theme='dark']"),
};

/** The value an appearance resolves a token to: its own declaration, else :root's. */
function valueOf(appearance: 'light' | 'dark', token: string): string {
  const name = token.slice(2);
  return declared[appearance][name] ?? declared.light[name] ?? '';
}

function rgba(css: string): [number, number, number, number] {
  const color = new Color(css).to('srgb');
  const [r, g, b] = color.coords.map((v) => v ?? 0);
  return [(r ?? 0) * 255, (g ?? 0) * 255, (b ?? 0) * 255, Number(color.alpha)];
}

/** A colour over an opaque ground, composited in sRGB as the browser draws it. */
function over(top: string, ground: string): string {
  const [r, g, b, a] = rgba(top);
  const [gr, gg, gb] = rgba(ground);
  const mix = (t: number, u: number): number => Math.round(t * a + u * (1 - a));
  return new Color('srgb', [mix(r, gr) / 255, mix(g, gg) / 255, mix(b, gb) / 255]).toString({
    format: 'hex',
    collapse: false,
  });
}

describe('the generated block of tokens.css', () => {
  it('sits between the markers once, and declares every token for both appearances and the overlay', () => {
    expect(tokensCss.split(GENERATED_START)).toHaveLength(2);
    expect(tokensCss.split(GENERATED_END)).toHaveLength(2);
    for (const token of CHROME_TOKENS) {
      const name = token.name.slice(2);
      expect(declared.light[name], token.name).toBeDefined();
      expect(overlay.light[name], token.name).toBe(declared.light[name]);
      if (token.dark) {
        expect(declared.dark[name], token.name).toBeDefined();
        expect(overlay.dark[name], token.name).toBe(declared.dark[name]);
      } else expect(declared.dark[name], token.name).toBeUndefined();
    }
  });

  it('steps the tones from the surface inside every solid surface', () => {
    for (const selector of SURFACE_SELECTORS)
      expect(customProperties(rules, selector), selector).toEqual(surface.light);
    expect(Object.keys(surface.light)).toEqual(['pt-tone', 'pt-tone-2', 'pt-tone-3']);
  });

  it('agrees with colors.generated.ts', () => {
    for (const appearance of APPEARANCES)
      for (const token of CHROME_TOKENS)
        expect(TOKEN_VALUES[appearance][token.name], `${appearance} ${token.name}`).toBeDefined();
  });
});

/** A generated value as it stands in one room: the two custom properties put in and the sums done. */
function inRoom(css: string, room: { hue: number; chroma: number }): string {
  const summed = css
    .replaceAll('var(--ts-room-h)', String(room.hue))
    .replace(/calc\(var\(--ts-room-c\) \* ([\d.]+)\)/g, (_, share: string) =>
      String(room.chroma * Number(share)),
    )
    .replace(/max\(([\d.e-]+), ([\d.]+)\)/g, (_, a: string, b: string) =>
      String(Math.max(Number(a), Number(b))),
    );
  if (!summed.startsWith('oklch(')) return summed;
  const color = new Color(summed).toGamut({ space: 'srgb', method: 'css' }).to('srgb');
  return color.toString({ format: 'rgb', collapse: false });
}

/** The ratio a pair draws in an appearance and a room, read from the sheet itself. */
function readPair(
  pair: (typeof PAIRS)[number],
  appearance: 'light' | 'dark',
  room: { hue: number; chroma: number },
): { ratio: number; drawn: string; ground: string } {
  const read = (token: string): string => inRoom(valueOf(appearance, token), room);
  const tone = pair.ground.surface
    ? inRoom(surface[appearance][pair.ground.token.slice(2)] ?? '', room)
    : read(pair.ground.token);
  const ground = over(tone, pair.ground.over ? over(read(pair.ground.over), '#ffffff') : '#ffffff');
  const drawn = over(read(pair.text), ground);
  return { ratio: Color.contrast(drawn, ground, 'WCAG21'), drawn, ground };
}

describe('every pair at its WCAG 2.2 floor (WASH.md 2)', () => {
  const home = { hue: ROOM.hue, chroma: ROOM.chroma };
  for (const appearance of APPEARANCES)
    for (const pair of PAIRS) {
      it(`${appearance}: ${pair.name}, in the default room and in rooms all round the circle`, () => {
        const at = readPair(pair, appearance, home);
        expect(at.ratio, `${at.drawn} on ${at.ground}`).toBeGreaterThanOrEqual(pair.floor);
        const reading = PAIR_READINGS.find(
          (r) => r.appearance === appearance && r.name === pair.name,
        );
        expect(reading?.wcag).toBeCloseTo(at.ratio, 0);
        const worst = ROOM_SAMPLES.map((room) => ({ room, ...readPair(pair, appearance, room) }))
          .sort((a, b) => a.ratio - b.ratio)
          .at(0);
        expect(
          worst?.ratio,
          `${worst?.drawn} on ${worst?.ground} at hue ${worst?.room.hue}, chroma ${worst?.room.chroma}`,
        ).toBeGreaterThanOrEqual(pair.floor);
      });
    }
});

describe('the room (WASH.md 1)', () => {
  it('draws no grey of its own: every tone but the statuses and the guides follows the two properties', () => {
    for (const appearance of APPEARANCES)
      for (const name of ['--pt-ground', '--pt-ground-deep', '--pt-paper', '--pt-ink', '--pt-dim'])
        expect(valueOf(appearance, name), `${appearance} ${name}`).toMatch(
          /^oklch\([\d.]+ calc\(var\(--ts-room-c\) \* [\d.]+\) var\(--ts-room-h\)\)$/,
        );
  });

  it('keeps the slide the brightest thing: the room is darker than a surface, a surface than white', () => {
    const l = (token: string): number =>
      Number(new Color(inRoom(valueOf('light', token), ROOM_SAMPLES[60] ?? ROOM)).to('oklch').l);
    expect(l('--pt-ground-deep')).toBeLessThan(l('--pt-ground'));
    expect(l('--pt-ground')).toBeLessThan(l('--pt-paper'));
    expect(l('--pt-paper')).toBeLessThan(1);
  });
});

describe("the slide's own colours", () => {
  it("leaves the General Translation theme's sheet with the deck's values", () => {
    expect(TOKENS.light.titanium).toBe('#8a8f98');
    expect(TOKENS.dark.titanium).toBe('#8a8f98');
    expect(TOKENS.light.paper).toBe(SEEDS.light.paper);
    expect(TOKENS.dark.ink).toBe(SEEDS.dark.ink);
  });
});

describe('the ramps', () => {
  it('builds twelve steps per hue and appearance with the seed at step 9 byte for byte', () => {
    for (const appearance of APPEARANCES) {
      for (const hue of HUES) {
        const ramp = RAMPS[appearance][hue] ?? [];
        expect(ramp, `${appearance} ${hue}`).toHaveLength(12);
        expect(ramp[8]).toBe(SEEDS[appearance][hue]);
        for (const step of ramp) expect(step).toMatch(/^#[0-9a-f]{6}$/);
        /* the text steps hold their floors on the subtle ground (step 2) */
        expect(Color.contrast(ramp[10] ?? '', ramp[1] ?? '', 'WCAG21')).toBeGreaterThanOrEqual(4.5);
        expect(Color.contrast(ramp[11] ?? '', ramp[1] ?? '', 'WCAG21')).toBeGreaterThanOrEqual(11);
      }
      const neutral = RAMPS[appearance].neutral ?? [];
      expect(neutral).toHaveLength(12);
      expect(neutral[0]).toBe(SEEDS[appearance].paper);
      expect(neutral[8]).toBe(SEEDS[appearance].titanium);
      expect(Color.contrast(neutral[9] ?? '', neutral[1] ?? '', 'WCAG21')).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(neutral[10]).toBe(SEEDS[appearance].ink2);
      expect(neutral[11]).toBe(SEEDS[appearance].ink);
    }
  });
});
