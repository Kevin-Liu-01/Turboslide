import { useContext, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { colorHexOf, deckTokens } from '@turboslide/render/theme-css';
import type { DeckTokens } from '@turboslide/render/theme-css';
import {
  COLOR_LABELS,
  COLOR_TOKENS,
  SEMANTIC_PALETTE,
  isColorToken,
  isHexColor,
} from '@turboslide/schema/color';
import type { ColorToken } from '@turboslide/schema/color';
import { deckAppearance } from '@turboslide/schema/deck';
import { contrastRatio } from '@turboslide/theme/contrast';
import { TOKENS } from '@turboslide/theme/tokens';
import { useTheme } from '@turboslide/viewer/theme';

import { EditorShellContext } from '../editor-shell-context';
import { cn } from '../lib/cn';
import { tipProps } from '../Tooltip';
import { LintMark } from './lint-mark';
import type { ControlProps } from './props';

import './palette.css';

/**
 * A Color as swatches and a custom field: the deck's tokens, each named in its tooltip, then the
 * hex digits with the colour in use, its contrast against the slide's ground, and the
 * color/off-palette lint mark while a hex is set. Every swatch paints the colour the deck's slides
 * draw (`useDeckTokens`). The swatch group carries the field's label and data-control, so the
 * window API's set(label, 'plate') clicks the swatch, and a hex goes through `<id>.hex`.
 */
type Rgb = [number, number, number];

/** A hex the field commits as it is typed: six digits, the hash optional. */
const COMPLETE_HEX = /^#?[0-9a-f]{6}$/i;

/**
 * The tokens the deck's slides draw in the deck's appearance, its theme under its brand kit, read
 * from the editor's document; outside the editor (a lone control in a
 * test), General Translation's sheet in the chrome's appearance.
 */
export function useDeckTokens(): DeckTokens {
  const shell = useContext(EditorShellContext);
  const chrome = useTheme();
  const deck = shell?.input.document.deck;
  return useMemo(
    () => (deck === undefined ? TOKENS[chrome] : deckTokens(deck, deckAppearance(deck))),
    [deck, chrome],
  );
}

const OFF_PALETTE = {
  rule: 'color/off-palette',
  proposal: 'A custom hex color on a primitive block instead of a palette token.',
} as const;

export function hexToRgb(hex: string): Rgb | null {
  const digits = hex.replace(/^#/, '');
  const full =
    digits.length === 3
      ? digits
          .split('')
          .map((char) => char + char)
          .join('')
      : digits;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/** `#abc` becomes `#aabbcc`, `ABCDEF` becomes `#abcdef`; null for anything else. */
export function normalizeHex(input: string): string | null {
  const rgb = hexToRgb(input.trim());
  if (rgb === null) return null;
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The RGB of a color value on the deck's slides: a token from the deck's tokens, a hex as written.
 */
export function colorRgb(value: string, tokens: DeckTokens): Rgb | null {
  const hex = colorHexOf(tokens, value);
  return hex === null ? hexToRgb(value) : hexToRgb(hex);
}

/**
 * The WCAG 2.2 contrast ratio of a color against the slide's ground (the deck's paper), to one
 * decimal, through the theme package's contrast module; null when unknown.
 */
export function contrastAgainstPaper(value: string, tokens: DeckTokens): number | null {
  const rgb = colorRgb(value, tokens);
  const paper = hexToRgb(tokens.paper);
  if (rgb === null || paper === null) return null;
  const ratio = contrastRatio(
    { r: rgb[0], g: rgb[1], b: rgb[2], a: 1 },
    { r: paper[0], g: paper[1], b: paper[2], a: 1 },
  );
  return Math.round(ratio * 10) / 10;
}

/**
 * The CSS paint of a swatch: the hex the colour paints on the deck's slides (`colorHexOf` over
 * the deck's tokens), so a swatch is the slide's colour and never the chrome's.
 */
export function swatchPaint(value: string, tokens: DeckTokens): string {
  return colorHexOf(tokens, value) ?? value;
}

const TOKEN_DOC: Readonly<Record<ColorToken, string>> = {
  ink: 'The text color; follows the theme.',
  paper: 'The sheet ground; follows the theme.',
  'ink-2': 'Body ink, a step lighter than ink.',
  titanium: 'The hint colour of slide numbers, prompts and credits.',
  hair: 'The 1 px rule.',
  'hair-soft': 'The soft rule between rows.',
  plate: 'The faint ground of a plate.',
  edge: 'The frame of a thumbnail or a capture.',
  green: `The semantic ok hue ${SEMANTIC_PALETTE.green}.`,
  amber: `The semantic warn hue ${SEMANTIC_PALETTE.amber}.`,
  red: `The semantic no hue ${SEMANTIC_PALETTE.red}.`,
  blue: 'The brand kit’s Primary: links and the key colour of charts and highlights.',
  accent:
    'The brand kit’s Accent, the second color of charts and highlights; Primary until a kit sets it.',
};

export function PaletteControl({ spec, onChange, disabled }: ControlProps) {
  const deckColors = useDeckTokens();
  const current = typeof spec.value === 'string' ? spec.value : '';
  const [draft, setDraft] = useState<string | null>(null);
  const [hexError, setHexError] = useState(false);
  const tokens = (spec.options ?? COLOR_TOKENS).filter(
    (option): option is ColorToken => typeof option === 'string' && isColorToken(option),
  );
  /* the schema takes a hex when the palette is not the whole set it accepts */
  const customAllowed = spec.schema.safeParse('#0a0a0a').success;
  const isHex = current !== '' && isHexColor(current);
  const contrast = current === '' ? null : contrastAgainstPaper(current, deckColors);

  const pick = (value: string | undefined) => {
    if (disabled) return;
    setHexError(false);
    setDraft(null);
    if (value === undefined) {
      if (spec.optional) onChange(undefined);
      return;
    }
    if (value !== current) onChange(value);
  };

  const commitHex = (raw: string) => {
    setDraft(null);
    const trimmed = raw.trim();
    if (trimmed === '') {
      setHexError(false);
      if (spec.optional) onChange(undefined);
      return;
    }
    const hex = normalizeHex(trimmed);
    if (hex === null) {
      setHexError(true);
      return;
    }
    setHexError(false);
    if (hex !== current) onChange(hex);
  };

  /* Enter and Space pick the focused swatch here, so the pick is one keydown in every browser and
     the stage's Enter (inline editing of the selected block) never reads the key: the Editor's
     document listener yields to chrome controls (Editor.tsx isChromeControlTarget) */
  const onSwatchKey = (event: KeyboardEvent<HTMLButtonElement>, value: string | undefined) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    pick(value);
  };

  const onHexKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitHex(event.currentTarget.value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(null);
      setHexError(false);
      event.currentTarget.blur();
    }
  };

  const shownHex = draft ?? (isHex ? current : '');
  const noneTip = tipProps({ name: 'None', doc: 'No color set: the grammar default applies.' });
  const hexTip = tipProps({
    name: 'Custom hex',
    doc: 'Six hex digits after the hash; a custom color is the same in both themes and is flagged color/off-palette.',
    key: 'Enter',
  });

  return (
    <span className="ts-ctl-color" data-value={current || undefined}>
      <span
        className="ts-ctl-swatches"
        role="group"
        aria-label={spec.label}
        data-control={spec.control}
      >
        {spec.optional ? (
          <button
            type="button"
            className={cn('pt-swatch ts-ctl-swatch is-none', current === '' && 'is-on')}
            aria-pressed={current === ''}
            aria-label={`${spec.label} none`}
            data-control={`${spec.control}.none`}
            disabled={disabled}
            onClick={() => pick(undefined)}
            {...noneTip}
            onKeyDown={(event) => {
              noneTip.onKeyDown(event);
              onSwatchKey(event, undefined);
            }}
          />
        ) : null}
        {tokens.map((token) => {
          const tip = tipProps({ name: COLOR_LABELS[token], doc: TOKEN_DOC[token] });
          return (
            <button
              key={token}
              type="button"
              className={cn('pt-swatch ts-ctl-swatch', current === token && 'is-on')}
              style={{ ['--swatch' as string]: swatchPaint(token, deckColors) }}
              aria-pressed={current === token}
              aria-label={`${spec.label} ${token}`}
              data-control={`${spec.control}.${token}`}
              data-token={token}
              disabled={disabled}
              onClick={() => pick(token)}
              {...tip}
              onKeyDown={(event) => {
                tip.onKeyDown(event);
                onSwatchKey(event, token);
              }}
            />
          );
        })}
      </span>
      {customAllowed ? (
        <span className="pt-field ts-ctl-hex" aria-invalid={hexError}>
          <i
            className="ts-ctl-hex-chip"
            style={
              current === ''
                ? undefined
                : { ['--swatch' as string]: swatchPaint(current, deckColors) }
            }
            aria-hidden="true"
          />
          <input
            aria-invalid={hexError}
            type="text"
            inputMode="text"
            spellCheck={false}
            autoComplete="off"
            maxLength={7}
            placeholder="#rrggbb"
            aria-label={`${spec.label} hex`}
            data-control={`${spec.control}.hex`}
            value={shownHex}
            disabled={disabled}
            {...hexTip}
            onChange={(event) => {
              const typed = event.target.value;
              /* a complete six digit value commits at once, so the window API's set() on the
                 field writes in one call; a shorter draft waits for
                 Enter or the blur */
              if (COMPLETE_HEX.test(typed.trim())) commitHex(typed);
              else setDraft(typed);
            }}
            onBlur={(event) => {
              hexTip.onBlur(event);
              if (draft !== null) commitHex(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              hexTip.onKeyDown(event);
              onHexKey(event);
            }}
          />
          {contrast !== null ? (
            <span
              className="ts-ctl-contrast"
              data-low={contrast < 3 ? '' : undefined}
              {...tipProps({
                name: 'Contrast',
                doc: `${contrast}:1 against the slide’s background; text wants 4.5:1, large type 3:1.`,
              })}
            >
              {contrast}:1
            </span>
          ) : null}
          {isHex ? (
            <LintMark rule={OFF_PALETTE.rule} severity={2} proposal={OFF_PALETTE.proposal} />
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
