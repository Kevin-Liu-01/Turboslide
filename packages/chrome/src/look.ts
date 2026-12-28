/**
 * Customize (docs/redesign/WASH.md 8): how this browser draws the interface. One record under
 * `ts-look`, stamped on the page's root as attributes and custom properties that tokens.css and the
 * shell's sheets read, so every page follows it and nothing but the menus' layout is React's. The
 * boot script runs `LOOK_BOOT_STATEMENT` before the first paint, and a page that reads the look
 * follows a change another tab makes. Reduced motion and tooltips stay with the editor's settings (chrome-preferences.ts).
 */

export type Look = {
  /** where the room's colour comes from: the slide, one hue, or none */
  colour: 'slide' | 'hue' | 'grey';
  /** the one hue, 0 to 359 */
  hue: number;
  /** how much of the room's chroma is used, 0.4 to 1.6 */
  strength: number;
  corners: 'round' | 'soft' | 'square';
  size: 'comfortable' | 'compact';
  text: 'small' | 'normal' | 'large';
  menus: 'panel' | 'row';
  tools: 'top' | 'bottom';
  /** the toolbar controls left out, by their `data-control` */
  hiddenTools: readonly string[];
  /** the toolbar controls in the person's own order; one that is not named keeps its place */
  toolOrder: readonly string[];
  slides: 'left' | 'right' | 'bottom';
  inspector: 'right' | 'left';
  /** whether the inspector opens with the editor on a wide window */
  inspectorOpen: 'always' | 'asked';
  /** the last edit in the title row: its clock, or the clock and when it was */
  lastEdit: 'icon' | 'words';
};

export const LOOK_STORAGE = 'ts-look';

export const DEFAULT_LOOK: Look = {
  colour: 'slide',
  hue: 264,
  strength: 1,
  corners: 'round',
  size: 'comfortable',
  text: 'normal',
  menus: 'panel',
  tools: 'top',
  hiddenTools: [],
  toolOrder: [],
  slides: 'left',
  inspector: 'right',
  inspectorOpen: 'always',
  lastEdit: 'icon',
};

/** The corner ladder's multiplier for each choice, and the type scale's. */
export const CORNER_SCALE: Readonly<Record<Look['corners'], number>> = {
  round: 1,
  soft: 0.45,
  square: 0,
};
export const TEXT_SCALE: Readonly<Record<Look['text'], number>> = {
  small: 0.92,
  normal: 1,
  large: 1.15,
};

/** The words each choice may hold; a stored value outside them is the default. */
const CHOICES = {
  colour: ['slide', 'hue', 'grey'],
  corners: ['round', 'soft', 'square'],
  size: ['comfortable', 'compact'],
  text: ['small', 'normal', 'large'],
  menus: ['panel', 'row'],
  tools: ['top', 'bottom'],
  slides: ['left', 'right', 'bottom'],
  inspector: ['right', 'left'],
  inspectorOpen: ['always', 'asked'],
  lastEdit: ['icon', 'words'],
} as const satisfies Partial<Record<keyof Look, readonly string[]>>;

const clamp = (value: unknown, low: number, high: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(high, Math.max(low, value))
    : fallback;

const names = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];

/** The record read back from storage over the defaults; anything unknown is left out. */
export function readLook(saved: string | null): Look {
  if (saved === null) return DEFAULT_LOOK;
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return DEFAULT_LOOK;
  }
  if (parsed === null || typeof parsed !== 'object') return DEFAULT_LOOK;
  const record = parsed as Record<string, unknown>;
  const choice = <TKey extends keyof typeof CHOICES>(key: TKey): Look[TKey] =>
    (CHOICES[key] as readonly unknown[]).includes(record[key])
      ? (record[key] as Look[TKey])
      : DEFAULT_LOOK[key];
  return {
    colour: choice('colour'),
    hue: clamp(record.hue, 0, 359, DEFAULT_LOOK.hue),
    strength: clamp(record.strength, 0.4, 1.6, DEFAULT_LOOK.strength),
    corners: choice('corners'),
    size: choice('size'),
    text: choice('text'),
    menus: choice('menus'),
    tools: choice('tools'),
    hiddenTools: names(record.hiddenTools),
    toolOrder: names(record.toolOrder),
    slides: choice('slides'),
    inspector: choice('inspector'),
    inspectorOpen: choice('inspectorOpen'),
    lastEdit: choice('lastEdit'),
  };
}

/** The chroma of a room at full strength, and the most one may have (tokens.css, palette.ts). */
export const ROOM_CHROMA = 0.12;
export const ROOM_CHROMA_MAX = 0.2;

/** The attributes and custom properties a look puts on the root; null takes one off. */
export function lookStamp(look: Look): {
  attributes: Record<string, string | null>;
  properties: Record<string, string | null>;
} {
  const own = look.colour === 'hue';
  return {
    attributes: {
      'data-ui-size': look.size === 'compact' ? 'compact' : null,
      'data-ui-menus': look.menus === 'row' ? 'row' : null,
      'data-ui-tools': look.tools === 'bottom' ? 'bottom' : null,
      'data-ui-slides': look.slides === 'left' ? null : look.slides,
      'data-ui-inspector': look.inspector === 'left' ? 'left' : null,
      'data-ui-colour': look.colour === 'slide' ? null : look.colour,
      'data-ui-edited': look.lastEdit === 'words' ? 'words' : null,
    },
    properties: {
      '--ts-round': look.corners === 'round' ? null : String(CORNER_SCALE[look.corners]),
      '--ts-text': look.text === 'normal' ? null : String(TEXT_SCALE[look.text]),
      '--ts-room-k': look.strength === 1 ? null : String(look.strength),
      '--ts-room-own-h': own ? String(look.hue) : null,
    },
  };
}

/** Writes a look on the root. */
export function stampLook(look: Look, root: HTMLElement = document.documentElement): void {
  const { attributes, properties } = lookStamp(look);
  for (const [name, value] of Object.entries(attributes))
    if (value === null) root.removeAttribute(name);
    else root.setAttribute(name, value);
  for (const [name, value] of Object.entries(properties))
    if (value === null) root.style.removeProperty(name);
    else root.style.setProperty(name, value);
}

/**
 * On the document's root in a page a share link opens, once the deck's first slide is drawn there
 * ahead of the editor: `1` when it stands beside the inspector's column, `0` when it has the whole
 * width, and the editor then starts with its inspector shut, so the slide never changes its size.
 */
export const LINK_PANEL_ATTRIBUTE = 'data-link-panel';

/** The window width from which the inspector may open with the editor. */
export const INSPECTOR_FROM_PX = 1200;

/**
 * `stampLook(readLook(...))` as a statement of the document's head, so the first paint has the
 * person's own layout; customize.test.ts runs it beside the module over every choice and holds the
 * two equal. `data-boot-panel` keeps the inspector's column for an editor that will open it.
 */
export const LOOK_BOOT_STATEMENT = `try{var tsLook=function(){var p=null;try{p=JSON.parse(localStorage.getItem('${LOOK_STORAGE}')||'null')}catch(e){}p=p&&typeof p==='object'?p:{};var r=document.documentElement,a=function(n,v){v===null?r.removeAttribute(n):r.setAttribute(n,v)},c=function(n,v){v===null?r.style.removeProperty(n):r.style.setProperty(n,v)},n=function(v,l,h,d){return typeof v==='number'&&isFinite(v)?Math.min(h,Math.max(l,v)):d},k=n(p.strength,0.4,1.6,1);a('data-ui-size',p.size==='compact'?'compact':null);a('data-ui-menus',p.menus==='row'?'row':null);a('data-ui-tools',p.tools==='bottom'?'bottom':null);a('data-ui-slides',p.slides==='right'||p.slides==='bottom'?p.slides:null);a('data-ui-inspector',p.inspector==='left'?'left':null);a('data-ui-colour',p.colour==='hue'||p.colour==='grey'?p.colour:null);a('data-ui-edited',p.lastEdit==='words'?'words':null);c('--ts-round',p.corners==='soft'?'${CORNER_SCALE.soft}':p.corners==='square'?'${CORNER_SCALE.square}':null);c('--ts-text',p.text==='small'?'${TEXT_SCALE.small}':p.text==='large'?'${TEXT_SCALE.large}':null);c('--ts-room-k',k===1?null:String(k));c('--ts-room-own-h',p.colour==='hue'?String(n(p.hue,0,359,${DEFAULT_LOOK.hue})):null);a('data-boot-panel',p.inspectorOpen!=='asked'&&innerWidth>=${INSPECTOR_FROM_PX}?'1':null)};tsLook()}catch(e){}`;
