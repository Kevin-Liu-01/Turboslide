// The chrome's colour as data (docs/redesign/WASH.md 2): the brand's seeds and the ramps the
// identity marks and the exports read, and every chrome colour token as a tone of the room, with
// its role and its floor. Framework free and free of any colour library:
// `scripts/build-colors.ts` runs colorjs.io over this module and writes the colour block of
// packages/chrome/src/tokens.css and `colors.generated.ts`; `colors.test.ts` holds every pair at
// its WCAG 2.2 floor in both appearances. The General Translation theme's sheet
// (`gt-ink-paper/sheet.css`, parity with Prototemplate's head.html) keeps its own values.

export type Appearance = 'light' | 'dark';
export const APPEARANCES: readonly Appearance[] = ['light', 'dark'];

/**
 * The brand's seeds (DESIGN.md 5.2): paper, ink, the second ink, titanium and five hues, and the
 * site's accent. The accent was an orange (#ff6a13, Kevin, 2026-10-16) and is the selection blue
 * since 2026-10-17 (Kevin: "make our accent/highlight color this blue"), so the landing's words,
 * pointers and links match its outlines and underlines.
 */
export type SeedName =
  'paper' | 'ink' | 'ink2' | 'titanium' | 'blue' | 'green' | 'amber' | 'red' | 'guide' | 'accent';

export const SEEDS: Readonly<Record<Appearance, Readonly<Record<SeedName, string>>>> = {
  light: {
    paper: '#ffffff',
    ink: '#070707',
    ink2: '#3a3d44',
    titanium: '#8a8f98',
    blue: '#2f5ce0',
    green: '#12a37a',
    amber: '#f0a020',
    red: '#e5484d',
    guide: '#d6336c',
    accent: '#2f5ce0',
  },
  dark: {
    paper: '#070707',
    ink: '#f2f2f0',
    ink2: '#b9bcc3',
    titanium: '#8a8f98',
    blue: '#2f5ce0',
    green: '#12a37a',
    amber: '#f0a020',
    red: '#e5484d',
    guide: '#d6336c',
    accent: '#2f5ce0',
  },
};

/** The hues that get a twelve step ramp beside the neutral one. */
export type HueName = 'blue' | 'green' | 'amber' | 'red' | 'guide';
export const HUES: readonly HueName[] = ['blue', 'green', 'amber', 'red', 'guide'];

/**
 * The twelve step roles of a ramp, Radix Colors 3.0.0's model (its values are not used: the
 * brand's ink is 6.30 CIEDE2000 from Radix gray12, research-type 3.2).
 */
export const STEP_ROLES: readonly string[] = [
  'app ground',
  'subtle ground',
  'component ground',
  'component ground, hovered',
  'component ground, pressed',
  'subtle line',
  'line and boundary',
  'strong line',
  'solid (the seed)',
  'solid, hovered',
  'secondary text',
  'text',
];

/** Steps 1 to 8 of a hue ramp sit at these OKLCH lightness targets. */
export const HUE_LIGHTNESS: Readonly<Record<Appearance, readonly number[]>> = {
  light: [0.994, 0.983, 0.958, 0.93, 0.9, 0.862, 0.81, 0.735],
  dark: [0.17, 0.205, 0.255, 0.295, 0.335, 0.385, 0.45, 0.54],
};

/** Steps 1 to 8 take this share of the seed's chroma, tapering toward the ends. */
export const CHROMA_TAPER: readonly number[] = [0.06, 0.12, 0.22, 0.32, 0.42, 0.52, 0.64, 0.8];

/** Step 10 moves the seed's lightness by this much: darker on light, lighter on dark. */
export const SOLID_HOVER_STEP = 0.045;

/**
 * Steps 2 to 8 of the neutral ramp (titanium's hue, its chroma at 40 % on steps 2 and 3); step 1 is
 * the paper, 9 titanium, 10 the solved secondary text, 11 the second ink, 12 the ink.
 */
export const NEUTRAL_LIGHTNESS: Readonly<Record<Appearance, readonly number[]>> = {
  light: [0.975, 0.95, 0.925, 0.9, 0.87, 0.82, 0.74],
  dark: [0.2, 0.245, 0.28, 0.315, 0.355, 0.42, 0.5],
};

/** The WCAG 2.2 floors: text SC 1.4.3, boundaries, glyphs and lines SC 1.4.11. */
export const FLOORS = { text: 4.5, boundary: 3, glyph: 3 } as const;

/** A solved ramp step holds its floor with this much to spare after rounding to sRGB hex. */
export const SPARE = 0.05;

/** The lightness step of the solver's walk in OKLCH. */
export const SOLVE_STEP = 0.0025;

/**
 * The room (docs/redesign/WASH.md 2): the interface takes one hue and one chroma from the deck in
 * front of the person, and every tone below is a fixed lightness at a share of that chroma. The
 * two custom properties are written on the root by packages/chrome/src/room.ts; this is the room
 * with no deck in it, and the one the generated values and readings are measured in.
 */
export const ROOM = Object.freeze({ hue: 264, chroma: 0.12, maxChroma: 0.2 });
export const ROOM_PROPERTIES = Object.freeze({ hue: '--ts-room-h', chroma: '--ts-room-c' });

/** How a token's value is made in one appearance. */
export type TokenSource =
  /** a recorded value that is the same in every room */
  | { kind: 'hex'; value: string }
  /** white or black at an alpha: a step over whatever is under it */
  | { kind: 'alpha'; base: 'white' | 'black'; alpha: number }
  /**
   * a lightness at a share of the room's chroma, in the room's hue, whole or at an alpha; `min` is
   * the least chroma it keeps in a room with none, so a selection stays a colour on a grey deck
   */
  | { kind: 'room'; l: number; share: number; alpha?: number; min?: number };

/** What a token is for, which decides whether a floor gates it. */
export type TokenRole =
  'ground' | 'text' | 'glyph' | 'selection' | 'disabled' | 'decorative' | 'scrim';

/** One colour token of the chrome. `dark` absent: declared on :root alone, one value for both. */
export type ChromeToken = {
  name: `--pt-${string}`;
  role: TokenRole;
  /** one or two sentences written above the declaration in tokens.css */
  note?: string;
  light: TokenSource;
  dark?: TokenSource;
  /** the value inside a solid surface (a menu, a panel, a dialog), where white would vanish */
  surface?: { light: TokenSource; dark: TokenSource };
};

const hex = (value: string): TokenSource => ({ kind: 'hex', value });
const white = (alpha: number): TokenSource => ({ kind: 'alpha', base: 'white', alpha });
const black = (alpha: number): TokenSource => ({ kind: 'alpha', base: 'black', alpha });
const room = (l: number, share: number, alpha?: number): TokenSource =>
  alpha === undefined ? { kind: 'room', l, share } : { kind: 'room', l, share, alpha };
const vivid = (l: number, share: number, min: number): TokenSource => ({
  kind: 'room',
  l,
  share,
  min,
});

/** The chrome's colour tokens in the order tokens.css declares them. */
export const CHROME_TOKENS: readonly ChromeToken[] = [
  {
    name: '--pt-ground',
    role: 'ground',
    note: 'The room: the window behind everything while a person works.',
    light: room(0.9, 0.36),
    dark: room(0.235, 0.3),
  },
  {
    name: '--pt-ground-deep',
    role: 'ground',
    note: 'The room at full strength, where the deck itself is the subject: the deck list and the site.',
    light: room(0.83, 0.62),
    dark: room(0.34, 0.6),
  },
  {
    name: '--pt-ground-show',
    role: 'ground',
    note: 'The room with the lights down: the slideshow and the presenter.',
    light: room(0.15, 0.3),
  },
  {
    name: '--pt-paper',
    role: 'ground',
    note: 'A solid surface over the room: a menu, a panel, a dialog, the slide strip.',
    light: room(0.975, 0.09),
    dark: room(0.3, 0.3),
  },
  { name: '--pt-ink', role: 'text', light: room(0.24, 0.4), dark: room(0.965, 0.1) },
  { name: '--pt-ink-2', role: 'text', light: room(0.35, 0.36), dark: room(0.88, 0.16) },
  {
    name: '--pt-dim',
    role: 'text',
    note: 'Secondary text: a time, a count, a key, a field label.',
    light: room(0.425, 0.36),
    dark: room(0.8, 0.2),
  },
  {
    name: '--pt-disabled',
    role: 'disabled',
    note: "A disabled control's text and glyph; exempt from SC 1.4.3 and reported.",
    light: room(0.62, 0.24),
    dark: room(0.58, 0.2),
  },
  {
    name: '--pt-on-ink',
    role: 'text',
    note: 'Text and glyphs on an ink fill: the primary button, a pressed key, a toast.',
    light: room(0.99, 0.03),
    dark: room(0.2, 0.3),
  },
  {
    name: '--pt-tone',
    role: 'decorative',
    note: 'The three steps a control stands on: at rest, under the pointer, open. White over the room; a step of the room itself inside a solid surface.',
    light: white(0.46),
    dark: white(0.085),
    surface: { light: room(0.5, 1, 0.09), dark: white(0.075) },
  },
  {
    name: '--pt-tone-2',
    role: 'decorative',
    light: white(0.72),
    dark: white(0.15),
    surface: { light: room(0.5, 1, 0.16), dark: white(0.14) },
  },
  {
    name: '--pt-tone-3',
    role: 'decorative',
    light: white(1),
    dark: white(0.24),
    surface: { light: room(0.5, 1, 0.26), dark: white(0.22) },
  },
  {
    name: '--pt-scrim',
    role: 'scrim',
    note: 'Under a dialog: the room darkens.',
    light: room(0.3, 0.5, 0.36),
    dark: black(0.52),
  },
  {
    name: '--pt-panel-ink',
    role: 'ground',
    note: 'The code panels, the presenter and the slideshow bar, dark in both appearances.',
    light: room(0.21, 0.3),
  },
  { name: '--pt-panel-text', role: 'text', light: white(0.92) },
  { name: '--pt-panel-text-2', role: 'text', light: white(0.7) },
  { name: '--pt-panel-tone', role: 'decorative', light: white(0.12) },
  { name: '--pt-panel-tone-2', role: 'decorative', light: white(0.22) },
  {
    name: '--pt-status-done',
    role: 'glyph',
    note: 'The status hues are the same in every room, on a glyph or a dot and never on text.',
    light: hex('#0b8a66'),
    dark: hex('#1fbf92'),
  },
  { name: '--pt-status-open', role: 'glyph', light: hex('#b06a00'), dark: hex('#f0a020') },
  { name: '--pt-status-refused', role: 'glyph', light: hex('#d63b41'), dark: hex('#ff6b6f') },
  {
    name: '--pt-select',
    role: 'selection',
    note: 'The selection on the slide: the ring, the handles, the marquee and the chip. It carries a white halo (--pt-select-halo), so it reads on a slide of its own hue.',
    light: vivid(0.535, 1.7, 0.17),
  },
  { name: '--pt-select-text', role: 'text', light: hex('#ffffff') },
  { name: '--pt-select-halo', role: 'selection', light: hex('#ffffff') },
  { name: '--pt-guide', role: 'selection', light: hex('#d6336c'), dark: hex('#f0397a') },
  {
    name: '--pt-accent',
    role: 'text',
    note: 'The room as text: a link, the current item, a key word.',
    light: vivid(0.46, 1.4, 0.13),
    dark: vivid(0.83, 0.8, 0.09),
  },
  {
    name: '--pt-accent-fill',
    role: 'ground',
    note: 'The room as a fill: the plate behind the current slide, a progress bar.',
    light: vivid(0.52, 1.5, 0.15),
  },
  { name: '--pt-accent-text', role: 'text', light: hex('#ffffff') },
];

/** The chrome's token names, for the lint and the tests. */
export const CHROME_TOKEN_NAMES: readonly string[] = CHROME_TOKENS.map((t) => t.name);

/** A pair's ground: one token, or a tint token over an opaque one, inside a solid surface or not. */
export type PairGround = { token: string; over?: string; surface?: boolean };

/** Two tokens that meet on screen, with the floor the pair holds (0: reported, not gated). */
export type ContrastPair = {
  name: string;
  text: string;
  ground: PairGround;
  floor: number;
  appearances?: readonly Appearance[];
};

const ROOM_GROUND: PairGround = { token: '--pt-ground' };
const DEEP: PairGround = { token: '--pt-ground-deep' };
const SURFACE: PairGround = { token: '--pt-paper' };
const SURFACE_KEY: PairGround = { token: '--pt-tone', over: '--pt-paper', surface: true };
const SURFACE_HOVER: PairGround = { token: '--pt-tone-2', over: '--pt-paper', surface: true };
const ROOM_KEY: PairGround = { token: '--pt-tone', over: '--pt-ground' };
const DEEP_KEY: PairGround = { token: '--pt-tone', over: '--pt-ground-deep' };
const DEEP_HOVER: PairGround = { token: '--pt-tone-2', over: '--pt-ground-deep' };
const ROOM_ON: PairGround = { token: '--pt-tone-3', over: '--pt-ground' };
const INK: PairGround = { token: '--pt-ink' };
const PANEL: PairGround = { token: '--pt-panel-ink' };

const on = (text: string, token: string, grounds: readonly [string, PairGround][]) =>
  grounds.map(([where, ground]): ContrastPair => ({
    name: `${text} on ${where}`,
    text: token,
    ground,
    floor: FLOORS.text,
  }));

/**
 * Every pair of the chrome the gate reads: text at 4.5:1, glyphs and the selection at 3:1, the
 * disabled text reported with a floor of 0. `colors.test.ts` holds each one in the room with no
 * deck and again in rooms all the way round the hue circle, from no chroma to the most a room may
 * take, so no deck a person opens can make the interface hard to read.
 */
export const PAIRS: readonly ContrastPair[] = [
  ...on('text', '--pt-ink', [
    ['the room', ROOM_GROUND],
    ['the deep room', DEEP],
    ['a surface', SURFACE],
    ['a key in the room', ROOM_KEY],
    ['a pressed key in the room', ROOM_ON],
    ['a hovered key in the deep room', DEEP_HOVER],
    ['a hovered row', SURFACE_HOVER],
  ]),
  ...on('second text', '--pt-ink-2', [
    ['the room', ROOM_GROUND],
    ['the deep room', DEEP],
    ['a surface', SURFACE],
    ['a hovered row', SURFACE_HOVER],
  ]),
  ...on('secondary text', '--pt-dim', [
    ['the room', ROOM_GROUND],
    ['a key in the room', ROOM_KEY],
    ['the deep room', DEEP],
    ['a key in the deep room', DEEP_KEY],
    ['a surface', SURFACE],
    ['a key', SURFACE_KEY],
    ['a hovered row', SURFACE_HOVER],
  ]),
  { name: 'text on ink', text: '--pt-on-ink', ground: INK, floor: FLOORS.text },
  {
    name: 'chip text on the selection',
    text: '--pt-select-text',
    ground: { token: '--pt-select' },
    floor: FLOORS.text,
  },
  { name: 'panel text on the panel', text: '--pt-panel-text', ground: PANEL, floor: FLOORS.text },
  {
    name: 'panel second text on the panel',
    text: '--pt-panel-text-2',
    ground: PANEL,
    floor: FLOORS.text,
  },
  { name: 'done on a surface', text: '--pt-status-done', ground: SURFACE, floor: FLOORS.glyph },
  { name: 'open on a surface', text: '--pt-status-open', ground: SURFACE, floor: FLOORS.glyph },
  {
    name: 'refused on a surface',
    text: '--pt-status-refused',
    ground: SURFACE,
    floor: FLOORS.glyph,
  },
  {
    name: 'the selection on its halo',
    text: '--pt-select',
    ground: { token: '--pt-select-halo' },
    floor: FLOORS.boundary,
  },
  ...on('the accent', '--pt-accent', [
    ['a surface', SURFACE],
    ['the room', ROOM_GROUND],
  ]),
  {
    name: 'white text on the accent fill',
    text: '--pt-accent-text',
    ground: { token: '--pt-accent-fill' },
    floor: FLOORS.text,
  },
  { name: 'disabled text (exempt)', text: '--pt-disabled', ground: SURFACE, floor: 0 },
];

/** The hues and chromas the pairs are measured in beside the room with no deck. */
export const ROOM_SAMPLES: readonly { hue: number; chroma: number }[] = Object.freeze(
  [0, 0.05, 0.12, ROOM.maxChroma].flatMap((chroma) =>
    Array.from({ length: 24 }, (_, i) => ({ hue: i * 15, chroma })),
  ),
);

/** The solid surfaces: inside one, the tones step from the surface and not from the room. */
export const SURFACE_SELECTORS: readonly string[] = ['.pt-surface', '.pt-float', '.pt-window'];

/**
 * The selectors tokens.css declares each appearance's values under. `[data-room]` is an element
 * that sets a room of its own (a band of the site, a pile on the stack page): a custom property
 * resolves its `var()` where it is declared, so the tones are declared there again.
 */
export const APPEARANCE_SELECTORS: Readonly<Record<Appearance, readonly string[]>> = {
  light: [':root', '[data-room]', ".ts-overlay[data-theme='light']"],
  dark: [
    ":root[data-theme='dark']",
    ":root[data-theme='dark'] [data-room]",
    ".ts-overlay[data-theme='dark']",
  ],
};

/** The markers of the generated block in tokens.css. */
export const GENERATED_START = '/* colors:generated:start */';
export const GENERATED_END = '/* colors:generated:end */';
