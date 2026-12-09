// A small argument parser: positionals, `--flag value`, `--flag=value` and boolean flags. A flag
// given twice collects both values. Flags whose names are in `valued` always take the next token
// as their value, so `--theme light,dark` never swallows a positional by accident.
import { UsageError } from './exit.ts';

export type Parsed = {
  positionals: string[];
  flags: Record<string, string | string[] | true>;
};

/** Flags that take a value (SPEC 7.2 and the M1 acceptance lines). */
export const VALUED_FLAGS: ReadonlySet<string> = new Set([
  'deck',
  'author',
  'author-id',
  'theme',
  'themes',
  'scale',
  'out',
  'cols',
  'thumb',
  'overlay',
  'kind',
  'rule',
  'layers',
  'budget',
  // admin migrate-storage (HR-K1#4b)
  'i-have-a-backup',
  'concurrency',
  'into',
  'url',
  'widths',
  'states',
  'jobs',
  'render',
  'base-revision',
  // `deck copy --at-revision <n>`: the copy holds the deck as it was at that revision
  'at-revision',
  'allow',
  'section',
  'after',
  'to',
  // the logo commands (docs/archive/rounds/FEATURES.md 4.11; commands/logo.ts): `--host` reads as `--to`, the
  // search's limit and collection, the insert's variant, slide and block
  'host',
  'limit',
  'collection',
  'variant',
  'slide',
  'block',
  'quality',
  'format',
  'tables',
  'appearance',
  'mode',
  'fonts',
  'plate',
  'gamma',
  'black',
  'white',
  'from',
  'timeout',
  'decks',
  'findings',
  'renders',
  'derived',
  'python',
  // export: the first-baseline target; `lint --baseline` stays a switch
  'baseline-target',
  // export: `--headings raster`, `--raster-scale auto|2|3`, `--picture-scale 2|3` (SPEC 8.2, 8.3,
  // 8.6). The render worker passes them as `--flag value`, so a bare flag here would read the
  // value as a slide id and leave the option at its default.
  'headings',
  'raster-scale',
  'picture-scale',
  // M2 writes (SPEC 7.2): the typed write path and the version commands.
  'slot',
  'set',
  'unset',
  'minutes',
  'note',
  'message',
  'm',
  'file',
  // M5 asset and material commands (SPEC 7.2)
  'role',
  'alt',
  'id',
  'title',
  'artist',
  'license',
  'source-url',
  'credit',
  'crop',
  'channel',
  'blur',
  'min-filter',
  'polarity',
  'recipe',
  'region',
  'detail',
  'settle',
  'source',
  'anchor',
  'preset',
  'uniforms',
  'backend',
  // deck transfer (docs/deck-transfer.md): `deck unpack --as`, `deck push --token --from-url`
  'as',
  'token',
  'from-url',
  // the freeform round (docs/freeform.md): block align, distribute, order and move --z; slide
  // set-layout with the layout's options as flags
  'blocks',
  'edge',
  'axis',
  'gap',
  'move',
  'z',
  'layout',
  'type',
  'ratio',
  'head',
  'align',
  'body',
  // the Google Slides parity round (docs/gslides-parity): `deck copy --name --slides`,
  // `text replace --slides`
  'name',
  'slides',
  // the parity round two (docs/archive/gslides-parity/SPEC-2.md section 3): the canvas, text, table,
  // shape, line, chart and diagram commands
  'group',
  'by',
  'about',
  'transparency',
  'brightness',
  'contrast',
  'color',
  'opacity',
  'angle',
  'distance',
  'blur',
  'range',
  'highlight',
  /* the polish round (docs/archive/rounds/POLISH.md 2.3 item 16): text style --size <px> */
  'size',
  'marker',
  'items',
  'level',
  'line',
  'before',
  'at',
  'count',
  'total',
  'adjust',
  // the parity round three (docs/archive/gslides-parity/SPEC-3.md section 12): the comment, share,
  // notification, account, presence, dither and background commands
  'principal',
  'editors-can-share',
  'viewers-can-download',
  'viewers-can-see-comments',
  'show-names-to-link-visitors',
  'allow-html-blocks',
  'activity-for-commenters',
  'avatar-png',
  'initials',
  'picture',
  'session',
  'expires-at',
  'fill',
  'stroke',
  'width',
  'dash',
  'radius',
  'start',
  'end',
  'weight',
  'bend',
  'points',
  'connect-start',
  'connect-end',
  'detach',
  'style',
  'pos',
  'add-vertical',
  'add-horizontal',
  'remove-vertical',
  'remove-horizontal',
  'border-color',
  'border-weight',
  'border-dash',
  'left',
  'right',
  'top',
  'bottom',
  // the parity round three (docs/archive/gslides-parity/SPEC-3.md section 12): comments, sharing, the
  // inbox, accounts, admin, presence, the dither and the background commands
  'mention',
  'assign',
  'block',
  'state',
  'search',
  'since',
  'limit',
  'email',
  'message',
  'expires',
  'label',
  'grant',
  'level',
  'variant',
  'view',
  'scope',
  'step',
  'batch',
  'pattern',
  'tone',
  'cell',
  'strength',
  'steps',
  'seed',
  'asset',
  'client',
  'kind',
  'password',
  'on',
  'dither',
  // the slide clock (HTML-SLIDES-DESIGN 2.4; commands/motion.ts): motion add's presets, keyframes,
  // path and timing, and slide transition's length
  'enter',
  'emphasis',
  'exit',
  'keyframes',
  'path',
  'delay',
  'ms',
  'easing',
  'repeat',
  'split',
  'stagger',
  'amount',
  'index',
]);

/**
 * Valued flags that also work bare: `lint --render <dir>` names a render directory while
 * `diff --render` is a switch, so a following `--flag` or the end of the line leaves it `true`.
 * `slide update --unset <pointer>` names a pointer while `deck set <path> --unset` is a switch
 * (gslides-parity SPEC 7.2.3 to 7.2.5).
 */
const OPTIONAL_VALUE_FLAGS: ReadonlySet<string> = new Set([
  'render',
  // `presence pointer --on` is a switch; `admin flag <name> --on false` names a value
  'on',
  // `share access <id> --mode link` names a mode; `--dither` alone is the toggle, with a value the preset
  'dither',
  'unset',
  // `text indent --out` is a switch (the step out); `export --out <dir>` names a directory
  'out',
  // `block crop --left .1` names a fraction; `table insert-columns --left` is a switch
  'left',
  'right',
  'top',
  'bottom',
]);

/** Short flags: `-m <note>` on version save (the acceptance line), `-h` for help. */
const SHORT_FLAGS: Readonly<Record<string, string>> = { m: 'm', h: 'help' };

export function parseArgs(argv: readonly string[]): Parsed {
  const positionals: string[] = [];
  const flags: Record<string, string | string[] | true> = {};
  const set = (name: string, value: string | true): void => {
    const current = flags[name];
    if (current === undefined) flags[name] = value;
    else if (value === true) return;
    else if (current === true) flags[name] = value;
    else if (Array.isArray(current)) current.push(value);
    else flags[name] = [current, value];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 0) {
        set(arg.slice(2, eq), arg.slice(eq + 1));
        continue;
      }
      const name = arg.slice(2);
      const next = argv[i + 1];
      if (VALUED_FLAGS.has(name)) {
        if (next === undefined || next.startsWith('--')) {
          if (OPTIONAL_VALUE_FLAGS.has(name)) {
            set(name, true);
            continue;
          }
          throw new UsageError(`--${name} needs a value`);
        }
        set(name, next);
        i += 1;
      } else {
        set(name, true);
      }
      continue;
    }
    const short = /^-([a-zA-Z])$/.exec(arg);
    const shortName = short?.[1] !== undefined ? SHORT_FLAGS[short[1]] : undefined;
    if (shortName !== undefined) {
      const next = argv[i + 1];
      if (VALUED_FLAGS.has(shortName)) {
        if (next === undefined || next.startsWith('-'))
          throw new UsageError(`-${short?.[1] ?? ''} needs a value`);
        set(shortName, next);
        i += 1;
      } else {
        set(shortName, true);
      }
      continue;
    }
    positionals.push(arg);
  }
  return { positionals, flags };
}

export function flagString(parsed: Parsed, name: string): string | undefined {
  const v = parsed.flags[name];
  if (v === undefined || v === true) return undefined;
  return Array.isArray(v) ? v[v.length - 1] : v;
}

export function flagBoolean(parsed: Parsed, name: string): boolean {
  const v = parsed.flags[name];
  if (v === undefined) return false;
  if (v === true) return true;
  const last = Array.isArray(v) ? v[v.length - 1] : v;
  return last !== 'false' && last !== '0';
}

export function flagNumber(parsed: Parsed, name: string, fallback: number): number {
  const v = flagString(parsed, name);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new UsageError(`--${name} wants a number, got ${v}`);
  return n;
}

/** Every value of a repeated flag, uncut: `--set /a=1 --set /b=x,y` keeps the comma. */
export function flagAll(parsed: Parsed, name: string): string[] {
  const v = parsed.flags[name];
  if (v === undefined || v === true) return [];
  return Array.isArray(v) ? [...v] : [v];
}

/** A comma list flag: `--theme light,dark` or repeated flags. */
export function flagList(parsed: Parsed, name: string, fallback: readonly string[]): string[] {
  const v = parsed.flags[name];
  if (v === undefined || v === true) return [...fallback];
  const raw = Array.isArray(v) ? v : [v];
  return raw
    .flatMap((s) => s.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
}
