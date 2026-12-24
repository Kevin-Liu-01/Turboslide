// The chrome's scales (docs/redesign/WASH.md 3 and 5): the stacking layers every floating surface
// takes, the corner ladder, the heights and the motion. Data only, framework free.
// `packages/chrome/src/tokens.css` declares each value as a custom property on `:root`, and
// `scale.test.ts` parses that file and asserts the two agree, the parity pattern of `tokens.ts`
// and `tokens.test.ts`.

/**
 * The ten named layers, bottom to top (DESIGN.md 2.2). The `Layer` primitive
 * (`packages/chrome/src/Layer.ts`) writes the value as the surface's z-index and keeps this order
 * among the surfaces open in the browser's top layer. A z-index under `LOCAL_Z_LIMIT` is local
 * order inside one stacking context and is not part of the scale.
 */
export const LAYERS = Object.freeze({
  /** the stage and everything in its own context: the overlay, chips, guides, cursors, cards */
  stage: 0,
  /** the notes slot, the narrow right panel and its drawer, the sidebar overlay, the banners */
  docked: 10,
  /** the name prompt bar, the conflict banner, the edit banner */
  bar: 20,
  /** the slideshow window and the presenter view over the editor */
  show: 30,
  /** every dialog with its scrim, the float dialog, the search card, the help card, the report */
  dialog: 40,
  /** menus, context menus, plate menus, pickers, the layout and swatch plates */
  popover: 50,
  /** toasts and snackbars */
  toast: 60,
  /** the tooltip */
  tooltip: 70,
  /** the hover preview of a slide */
  preview: 80,
  /** the keyboard skip link on /home and /decks */
  skip: 90,
});

export type LayerName = keyof typeof LAYERS;

/** The layer names in ascending order. */
export const LAYER_NAMES: readonly LayerName[] = Object.freeze(
  (Object.keys(LAYERS) as LayerName[]).sort((a, b) => LAYERS[a] - LAYERS[b]),
);

/** A z-index under this value is local order inside a stacking context (DESIGN.md 2.6). */
export const LOCAL_Z_LIMIT = 5;

/** The custom property that carries a layer's value: `--ts-layer-<name>`. */
export function layerProperty(name: LayerName): string {
  return `--ts-layer-${name}`;
}

/** True when a name is one of the ten layers. */
export function isLayerName(name: string): name is LayerName {
  return Object.prototype.hasOwnProperty.call(LAYERS, name);
}

/**
 * The corner ladder, in px at Round corners: a chip, a control, a plate (a menu, a picker, a
 * toast), a window (a dialog, a panel, the slide strip). Every rung is multiplied by `--ts-round`,
 * which Customize > Corners sets (`ROUNDNESS`), so one number reshapes the whole interface. A box
 * inside a rounded box takes the outer corner less its inset. A slide keeps its theme's corners.
 */
export const RADII = Object.freeze({
  chip: 10,
  control: 16,
  plate: 24,
  window: 28,
  round: '50%',
});

export type RadiusName = keyof typeof RADII;

/** The custom property of each rung that has one; round is written as a value. */
export const RADIUS_TOKENS = Object.freeze({
  chip: '--pt-radius-sm',
  control: '--pt-radius',
  plate: '--pt-radius-md',
  window: '--pt-radius-lg',
} as const satisfies Partial<Record<RadiusName, string>>);

/** What Customize > Corners multiplies the ladder by. */
export const ROUNDNESS = Object.freeze({ round: 1, soft: 0.5, square: 0 });

/**
 * The height of a control and the size of its text, in px, at each density of Customize >
 * Density. A phone and a tablet always take Comfortable: a finger needs the 40 px.
 */
export const DENSITY = Object.freeze({
  comfortable: Object.freeze({ control: 40, row: 40, text: 14 }),
  compact: Object.freeze({ control: 32, row: 32, text: 13 }),
});

/**
 * The motion scale (docs/redesign/WASH.md 5). One curve for every fade; one critically damped
 * spring for a thing that travels to a place and must land on it (a slide, a panel, the plate
 * behind the current card); one livelier spring for a thing that arrives (a menu, a dialog, a
 * toast), which passes its size by a hair and settles. Exits are short and never sprung. Nothing
 * here holds an input: a control answers in the frame of its press and a surface takes the pointer
 * from its first frame. `packages/chrome/src/tokens.css` declares each as a custom property on
 * `:root` (`MOTION_TOKENS`), `scale.test.ts` holds the two to each other, and the brand lint's
 * `css/motion-token` refuses a transition or an animation that names anything else. Scripts that
 * animate read these numbers, so a script and a sheet move alike. Reduced motion, from the system
 * or from Customize, sets every duration and distance to 0 in one place.
 */
export const MOTION = Object.freeze({
  /** the house curve: leaves fast, lands soft; never `ease-in` */
  ease: Object.freeze([0.2, 0.9, 0.25, 1] as const),
  /** the spring's length; the spring is 0.1 % from rest at its end */
  springMs: 340,
  /** how many stops the spring is sampled into for CSS `linear()` */
  springStops: 17,
  /** menus, popovers, tooltips, toasts and dialogs coming in */
  inMs: 260,
  /** every exit; an exit takes no pointer from its first frame */
  outMs: 110,
  /** colour and fill on hover, fine pointers only */
  tintMs: 130,
  /** a view coming in and going out, with no delay */
  viewInMs: 340,
  viewOutMs: 110,
  /** the room changing hue: long enough to read as light, and nothing waits for it */
  roomMs: 420,
  /** the scale a control takes on pointerdown, and the scale of a small key (a chip, a row) */
  press: 0.94,
  pressSmall: 0.98,
  /** an overlay's travel from its anchor's side as it enters, in px, and the scale it grows from */
  rise: 8,
  fromScale: 0.86,
  /** the arriving spring's damping: 1 never passes its end, this passes it by 2 % */
  bounceDamping: 0.78,
  /** the hover plate (REBUILD.md G6): its slide between neighbours and its first showing */
  plate: Object.freeze({
    /** the slide's length is min(maxMs, baseMs + distance * perPx) */
    baseMs: 160,
    maxMs: 260,
    perPx: 0.2,
    /** two controls are neighbours when the gap between them on one axis is at most this, in px */
    neighbourGap: 32,
    /** a plate shown from rest grows from this scale and opacity, this far behind the pointer */
    enterScale: 0.94,
    enterOpacity: 0.7,
    enterBack: 4,
    /** how long a mouse's last move still counts as its velocity, in ms */
    velocityWindowMs: 100,
    /**
     * the steepest start a slide may take, as a share of the spring's rate: a launch at the rate
     * or under never passes the end; an enter from rest takes the lower share
     */
    launchCap: 1,
    enterLaunchCap: 0.4,
  }),
});

/** The house curve as CSS. */
export function easeCss(): string {
  const [x1, y1, x2, y2] = MOTION.ease;
  return `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`;
}

let rate: number | undefined;

/**
 * The spring's rate over its own length: the w of x(t) = 1 - (1 + wt) e^(-wt) for t from 0 to 1,
 * found so the spring is 0.1 % from rest at t = 1 (about 9.23). Solved once.
 */
export function springRate(): number {
  if (rate !== undefined) return rate;
  const end = MOTION.springMs / 1000;
  let lo = 1;
  let hi = 400;
  for (let i = 0; i < 80; i += 1) {
    const w = (lo + hi) / 2;
    if ((1 + w * end) * Math.exp(-w * end) > 0.001) lo = w;
    else hi = w;
  }
  rate = ((lo + hi) / 2) * end;
  return rate;
}

/**
 * The critically damped spring's progress at time `t` of its length (0 to 1), launched with the
 * slope `launch` (progress per length; 0 from rest): x(t) = 1 - (1 + (w - launch) t) e^(-wt). A
 * launch at the rate or under never passes the end; a negative launch first moves away from the
 * end, then turns back (the hover plate's momentum, hover-plate.ts).
 */
export function springAt(t: number, launch = 0): number {
  const w = springRate();
  return 1 - (1 + (w - launch) * t) * Math.exp(-w * t);
}

/** The spring's slope at time `t` of its length, in progress per length. */
export function springSlopeAt(t: number, launch = 0): number {
  const w = springRate();
  return (launch + w * (w - launch) * t) * Math.exp(-w * t);
}

/**
 * The spring as progress at each of `MOTION.springStops` even steps over its length, launched with
 * `launch`; the last stop is 1. Four decimals, which is finer than a pixel over any travel the
 * chrome makes. With no launch this is `--pt-spring`.
 */
export function springStops(launch = 0): number[] {
  const count = MOTION.springStops;
  return Array.from({ length: count }, (_, i) =>
    i === count - 1 ? 1 : Math.round(springAt(i / (count - 1), launch) * 10000) / 10000,
  );
}

/** The spring as a CSS `linear()` easing, so it runs on the compositor; solved once per launch. */
export function springCss(launch = 0): string {
  return `linear(${springStops(launch).join(', ')})`;
}

/**
 * The arriving spring sampled like the other: underdamped at `MOTION.bounceDamping`, at rest to
 * 0.1 % by its end, so it runs on the compositor as a CSS `linear()` easing.
 */
export function bounceStops(): number[] {
  const z = MOTION.bounceDamping;
  const w = 6.9 / z;
  const d = w * Math.sqrt(1 - z * z);
  const count = MOTION.springStops;
  return Array.from({ length: count }, (_, i) => {
    if (i === count - 1) return 1;
    const t = i / (count - 1);
    const x = 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t));
    return Math.round(x * 10000) / 10000;
  });
}

/** The arriving spring as CSS. */
export function bounceCss(): string {
  return `linear(${bounceStops().join(', ')})`;
}

/** The hover plate's slide between two controls whose centres are `distance` px apart. */
export function plateSlideMs(distance: number): number {
  const { baseMs, maxMs, perPx } = MOTION.plate;
  return Math.round(Math.min(maxMs, baseMs + Math.max(0, distance) * perPx));
}

/**
 * The motion custom properties tokens.css declares on `:root`, by name, with their values. A
 * duration's name starts `--pt-dur-`; the three curves are `--pt-ease`, `--pt-spring` and `--pt-bounce`.
 */
export const MOTION_TOKENS: Readonly<Record<string, string>> = Object.freeze({
  '--pt-ease': easeCss(),
  '--pt-spring': springCss(),
  '--pt-bounce': bounceCss(),
  '--pt-dur-spring': `${MOTION.springMs}ms`,
  '--pt-dur-in': `${MOTION.inMs}ms`,
  '--pt-dur-out': `${MOTION.outMs}ms`,
  '--pt-dur-tint': `${MOTION.tintMs}ms`,
  '--pt-dur-view': `${MOTION.viewInMs}ms`,
  '--pt-dur-room': `${MOTION.roomMs}ms`,
  '--pt-dur-view-out': `${MOTION.viewOutMs}ms`,
  '--pt-press': String(MOTION.press),
  '--pt-press-small': String(MOTION.pressSmall),
  '--pt-rise': `${MOTION.rise}px`,
  '--pt-from-scale': String(MOTION.fromScale),
});

/**
 * What the reduced motion block of tokens.css writes over the motion tokens: every duration 0,
 * the overlay's travel 0 and its scale 1, so a surface lands on its end state at once. The press
 * scales stay: a press is a state shown in the frame of the pointerdown, not a motion, and its
 * release takes the out duration, which is 0 here.
 */
export const REDUCED_MOTION_TOKENS: Readonly<Record<string, string>> = Object.freeze({
  '--pt-dur-spring': '0ms',
  '--pt-dur-in': '0ms',
  '--pt-dur-out': '0ms',
  '--pt-dur-tint': '0ms',
  '--pt-dur-view': '0ms',
  '--pt-dur-room': '0ms',
  '--pt-dur-view-out': '0ms',
  '--pt-rise': '0px',
  '--pt-from-scale': '1',
});
