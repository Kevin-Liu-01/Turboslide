import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useEffect, useRef } from 'react';

import type { DeckTokens } from '@turboslide/render/theme-css';
import type { KitColor } from '@turboslide/schema/brand';
import { KIT_COLORS, KIT_COLOR_TOKENS, KIT_COLOR_WORDS } from '@turboslide/schema/brand';
import { COLOR_LABELS, COLOR_TOKENS, isHexColor } from '@turboslide/schema/color';
import type { Color, ColorToken, HexColor } from '@turboslide/schema/color';
import { composite, parseColor, toHex } from '@turboslide/theme/contrast';
import type { TokenName } from '@turboslide/theme/tokens';

import { swatchPaint, useDeckTokens } from '../inspector/palette';
import { cn } from '../lib/cn';
import { useMountEffect } from '../lib/useMountEffect';
import { PICKERS } from '../menus/strings';
import { tipProps } from '../Tooltip';
import { usePlate, useStart } from '../usePlate';
import { ColorField } from './ColorField';

import './Pickers.css';

/**
 * The colour plate: the brand kit's six colours (each writes its token, so the colour follows the
 * kit), the theme's tokens, None, and a free colour (ColorField), under a toolbar button or a menu
 * row. Every pick is one write. `hexOnly` draws the free colour alone for a value that takes a hex
 * and no token, with `onPreview` hearing each draft. `tones` offers Ink and Muted only, for a block
 * whose schema takes a tone and no colour. Every swatch paints the colour the deck's slides draw
 * (`useDeckTokens`). The plate is a dialog that closes on Esc, with the focus back on its anchor,
 * and on a click outside. Its container is `<control>.menu`.
 */
export type ColorPlateProps = {
  anchor: HTMLElement;
  /** the accessible name: the control's label */
  label: string;
  current: Color | 'none' | undefined;
  /** Ink and Muted only (a heading or paragraph tone) */
  tones?: boolean;
  onPick: (value: Color | 'none') => void;
  onClose: () => void;
  control: string;
  /** the colour field alone, for a value that takes a hex and no token (the brand kit's roles) */
  hexOnly?: boolean;
  /** each draft colour of the field while it changes */
  onPreview?: (hex: HexColor) => void;
};

/**
 * The hex a kit role shows: the value of its token on the deck's slides, the kit's own value when
 * it names one and the deck's theme's value when it does not.
 */
export function kitRoleHex(tokens: DeckTokens, role: KitColor): string {
  return tokens[KIT_COLOR_TOKENS[role] as TokenName];
}

/**
 * The hex the colour field starts from: the colour the target draws on the deck's slides, a
 * translucent token (the hairlines) composited on the deck's paper, the deck's ink for None.
 */
export function fieldStartHex(current: Color | 'none' | undefined, tokens: DeckTokens): string {
  const paint =
    current === undefined || current === 'none' ? tokens.ink : swatchPaint(current, tokens);
  const color = parseColor(paint) ?? parseColor(tokens.ink);
  if (color === null) return '#000000';
  const paper = parseColor(tokens.paper);
  return toHex(color.a < 1 && paper !== null ? composite(color, paper) : color);
}

export function ColorPlate({
  anchor,
  label,
  current,
  tones = false,
  onPick,
  onClose,
  control,
  hexOnly = false,
  onPreview,
}: ColorPlateProps) {
  const root = useRef<HTMLDivElement>(null);
  /* it stands under its anchor until placed, since its first swatch takes the focus */
  const start = useStart(anchor);
  usePlate(root, { layer: 'popover', anchor, side: 'below', gap: 6 });
  const words = PICKERS.colors;
  const deckColors = useDeckTokens();

  /* the first swatch takes the focus once, on mount: a later render of the caller would move it
     out of the hex field mid word */
  useMountEffect(() => {
    root.current
      ?.querySelector<HTMLElement>(hexOnly ? `[data-control="${control}.custom.area"]` : 'button')
      ?.focus();
  });

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (!(event.target instanceof Node)) return;
      if (root.current?.contains(event.target) || anchor.contains(event.target)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [anchor, onClose]);

  const onKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      anchor.focus();
    }
  };

  /* the kit's six colours first: each swatch writes its token (KIT_COLOR_TOKENS), so a heading
     painted Primary follows the kit when the kit changes; the swatch paints the role's hex on the
     deck's slides */
  const kitOptions: ReadonlyArray<{ value: ColorToken; role: KitColor; hex: string }> =
    tones || hexOnly
      ? []
      : KIT_COLORS.map((role) => ({
          value: KIT_COLOR_TOKENS[role] as ColorToken,
          role,
          hex: kitRoleHex(deckColors, role),
        }));
  const options: ReadonlyArray<{ value: Color | 'none'; label: string }> = tones
    ? [
        { value: 'ink', label: 'Ink' },
        { value: 'titanium', label: 'Muted' },
      ]
    : [
        ...COLOR_TOKENS.map((token) => ({ value: token, label: COLOR_LABELS[token] })),
        { value: 'none', label: words.none },
      ];
  const shown: Color | 'none' = current ?? (tones ? 'ink' : 'none');

  return (
    <div
      ref={root}
      className="ts-plate-anchored pt-float ts-color-plate ts-chrome"
      role="dialog"
      aria-label={label}
      style={start}
      data-control={`${control}.menu`}
      onKeyDown={onKey}
    >
      {kitOptions.length > 0 ? (
        <div className="ts-color-grid ts-color-kit" role="group" aria-label="Brand kit colours">
          {kitOptions.map((option) => (
            <button
              key={option.role}
              type="button"
              className={cn('ts-color-swatch', shown === option.value && 'is-on')}
              aria-label={KIT_COLOR_WORDS[option.role].name}
              aria-pressed={shown === option.value}
              data-control={`${control}.kit.${option.role}`}
              data-token={option.value}
              style={{ background: option.hex }}
              onClick={() => onPick(option.value)}
              {...tipProps({
                name: `${KIT_COLOR_WORDS[option.role].name} ${option.hex}`,
                doc: `${KIT_COLOR_WORDS[option.role].line}; the token ${option.value}`,
              })}
            />
          ))}
        </div>
      ) : null}
      {hexOnly ? null : (
        <div className="ts-color-grid">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={cn(
                'ts-color-swatch',
                shown === option.value && 'is-on',
                option.value === 'none' && 'is-none',
              )}
              aria-label={option.label}
              aria-pressed={shown === option.value}
              data-control={`${control}.${option.value}`}
              style={
                option.value === 'none'
                  ? undefined
                  : { background: swatchPaint(option.value, deckColors) }
              }
              onClick={() => onPick(option.value)}
              {...tipProps({ name: option.label })}
            />
          ))}
        </div>
      )}
      {tones ? null : (
        <ColorField
          value={fieldStartHex(current, deckColors)}
          label={label}
          control={control}
          {...(onPreview === undefined
            ? {}
            : {
                onDraft: (hex: string) => {
                  if (isHexColor(hex)) onPreview(hex);
                },
              })}
          onApply={(hex) => {
            if (isHexColor(hex)) onPick(hex);
          }}
        />
      )}
    </div>
  );
}
