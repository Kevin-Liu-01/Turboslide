import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import { ICON_COLORS, ICON_NAMES, iconSymbolId } from '@turboslide/schema/icon-names';
import type { IconColor, IconName } from '@turboslide/schema/icon-names';

import { Seg } from './Seg';
import type { SegOption } from './Seg';
import { ToolButton } from './ToolButton';
import { tipProps } from './Tooltip';

import './IconPicker.css';

/**
 * The symbols of the theme's sprite, drawn through <use href="#i-name">: a filter, the grid and an
 * optional tone switcher. One card serves the inspector's icon field, the Insert menu and the
 * palette's icon prompt; the caller owns the value and closes the card.
 */
const TONES: readonly SegOption<'none' | IconColor>[] = [
  { value: 'none', label: 'none', title: 'No hue', doc: 'The icon takes the ink.' },
  ...ICON_COLORS.map((color) => ({
    value: color,
    label: color,
    title: `Tone ${color}`,
    doc: `The hue for ${color}, on icons only.`,
  })),
];

/** A symbol from the sprite at 16px, fill currentColor. */
export function Glyph({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg className="ts-glyph" viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
      <use href={`#${iconSymbolId(name)}`} />
    </svg>
  );
}

/** The symbols whose name contains the query, every one for an empty query. */
export function filterIcons(query: string): readonly IconName[] {
  const q = query.trim().toLowerCase();
  return q === '' ? ICON_NAMES : ICON_NAMES.filter((name) => name.includes(q));
}

export type IconGridProps = {
  /** the accessible name prefix: `list: Icon 1`, `Insert icon` */
  label: string;
  value?: IconName;
  names: readonly IconName[];
  onPick: (name: IconName) => void;
  /** draws a None tile first, which removes the icon (an optional field) */
  onNone?: () => void;
  /** the tiles' data-control prefix: `<prefix>.<name>` and `<prefix>.none` */
  tileControl?: string;
  /**
   * mounted for the window API alone while the card is closed: hidden, out of the accessibility
   * tree and the Tab order, each tile its id, its picked state and its click
   */
  hidden?: boolean;
};

/** The grid, one tile per symbol, with an optional None tile first. */
export function IconGrid({
  label,
  value,
  names,
  onPick,
  onNone,
  tileControl,
  hidden = false,
}: IconGridProps) {
  const tile = (name: string) => (tileControl === undefined ? undefined : `${tileControl}.${name}`);
  if (hidden) {
    /* the grid's class draws `display: grid`, which would outrank the hidden attribute */
    return (
      <div hidden>
        {onNone !== undefined ? (
          <button
            type="button"
            className={value === undefined ? 'is-on' : undefined}
            data-control={tile('none')}
            onClick={onNone}
          />
        ) : null}
        {names.map((name) => (
          <button
            key={name}
            type="button"
            className={name === value ? 'is-on' : undefined}
            data-control={tile(name)}
            onClick={() => onPick(name)}
          />
        ))}
      </div>
    );
  }
  return (
    <div className="ts-iconpicker-grid pt-scroll" role="listbox" aria-label={`${label} symbols`}>
      {onNone !== undefined ? (
        <button
          type="button"
          role="option"
          aria-selected={value === undefined}
          className={value === undefined ? 'ts-iconpicker-cell is-on' : 'ts-iconpicker-cell'}
          aria-label={`${label} none`}
          data-control={tile('none')}
          onClick={onNone}
          {...tipProps({ name: 'None', doc: 'Removes the icon.' })}
        >
          <span className="ts-iconpicker-none" aria-hidden="true" />
        </button>
      ) : null}
      {names.map((name) => (
        <button
          key={name}
          type="button"
          role="option"
          aria-selected={name === value}
          className={name === value ? 'ts-iconpicker-cell is-on' : 'ts-iconpicker-cell'}
          aria-label={`${label} ${name}`}
          data-control={tile(name)}
          onClick={() => onPick(name)}
          {...tipProps({ name })}
        >
          <Glyph name={name} size={22} />
        </button>
      ))}
      {names.length === 0 ? <p className="ts-iconpicker-empty">No symbol matches.</p> : null}
    </div>
  );
}

export type IconPickerProps = {
  /** the accessible name prefix: `list: Icon 1`, `Insert icon` */
  label: string;
  value?: IconName;
  onPick: (name: IconName) => void;
  onClose: () => void;
  /** the tone Seg, when the field carries one (the Icon object) */
  tone?: { value: IconColor | undefined; onChange: (tone: IconColor | undefined) => void };
  /** the data-control prefix for the filter, the tiles (`<control>.<name>`) and the tone Seg */
  control?: string;
  /** a None tile before the symbols, which removes the icon (the inspector's optional field) */
  onNone?: () => void;
  /** the card closes when the pointer presses outside it; off when the caller owns that */
  closeOnOutsidePress?: boolean;
  /**
   * Inside a Dialog: the host owns the dialog role, the title, the close button and the focus
   * trap, so the picker draws the filter and the grid alone and every symbol carries
   * `<control>.pick.<name>` for the window API.
   */
  embedded?: boolean;
  className?: string;
};

export function IconPicker({
  label,
  value,
  onPick,
  onClose,
  tone,
  control,
  onNone,
  closeOnOutsidePress = true,
  embedded = false,
  className,
}: IconPickerProps) {
  const [query, setQuery] = useState('');
  const card = useRef<HTMLDivElement>(null);

  /* a press outside the card closes it; the listener lives only while the card is mounted */
  useEffect(() => {
    if (!closeOnOutsidePress || embedded) return;
    const onDown = (event: MouseEvent) => {
      if (card.current && event.target instanceof Node && !card.current.contains(event.target))
        onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [closeOnOutsidePress, embedded, onClose]);

  const names = filterIcons(query);
  const filterTip = tipProps({
    name: 'Filter symbols',
    doc: 'Type part of a name; Enter picks the first match.',
    key: 'Enter',
  });

  const onFilterKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === 'Enter') {
      const first = names[0];
      if (first !== undefined) {
        event.preventDefault();
        onPick(first);
      }
    }
  };

  return (
    <div
      ref={card}
      className={['ts-iconpicker', embedded ? 'is-embedded' : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
      role={embedded ? undefined : 'dialog'}
      aria-label={embedded ? undefined : `${label} symbols`}
      data-control={control ? `${control}.${embedded ? 'symbols' : 'picker'}` : undefined}
    >
      <div className="ts-iconpicker-tools">
        <input
          className="pt-field ts-iconpicker-filter"
          type="search"
          value={query}
          placeholder="Filter symbols"
          aria-label={`${label} filter`}
          data-control={control ? `${control}.filter` : undefined}
          autoComplete="off"
          spellCheck={false}
          ref={embedded ? undefined : (el) => el?.focus()}
          {...filterTip}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            filterTip.onKeyDown(event);
            onFilterKey(event);
          }}
        />
        {embedded ? null : (
          <ToolButton
            title="Close the picker (Esc)"
            icon="close"
            ariaLabel={`${label}: close the picker`}
            onClick={onClose}
          />
        )}
      </div>
      <IconGrid
        label={label}
        value={value}
        names={names}
        onPick={onPick}
        onNone={onNone}
        tileControl={control === undefined ? undefined : embedded ? `${control}.pick` : control}
      />
      {tone ? (
        <div className="ts-iconpicker-tone">
          <Seg
            options={TONES}
            value={tone.value ?? 'none'}
            onChange={(next) => tone.onChange(next === 'none' ? undefined : next)}
            label={`${label} tone`}
            className="ts-iconpicker-tones"
            control={control ? `${control}.color` : undefined}
          />
        </div>
      ) : null}
    </div>
  );
}
