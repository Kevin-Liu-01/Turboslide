import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { Color } from '@turboslide/schema/color';
import { COLOR_LABELS, COLOR_TOKENS, isHexColor } from '@turboslide/schema/color';

import type { EditorDispatch } from '../dispatch';
import type { EditorHandle } from '../editor-shell';
import { Icon } from '../icons';
import type { IconName } from '../icons';
import { cn } from '../lib/cn';
import { Select } from '../Select';
import type { SelectProps } from '../Select';
import { tipProps } from '../Tooltip';
import type { TipInput } from '../Tooltip';
import { swatchPaint, useDeckTokens } from './palette';

import './fields.css';

/**
 * The controls the Format options sections share: a number field, a slider with its number, a row
 * of choices, a radio list, a dropdown, a switch, a colour row, a button, and the write context
 * every section receives. Values are numbers and tokens; a section turns them into one action call.
 */
export type SectionWrite = {
  slideId: string;
  revision: number;
  dispatch: EditorDispatch;
  busy: boolean;
  /** reports a rejected write in the panel's notice line */
  report: (promise: Promise<unknown>) => void;
  editor?: EditorHandle;
};

/** The other names the window API finds a control by, one a line (packages/agent window/controls). */
const alsoProps = (names: ReadonlyArray<string> | undefined): { 'data-control-also'?: string } =>
  names === undefined ? {} : { 'data-control-also': names.join('\n') };

/** The most letters a name may have beside a number in half the panel's width. */
const SHORT_NAME = 8;

/**
 * A number with its name inside the pill: Enter and blur commit, Esc restores, the arrows step.
 * `short` is the letter drawn for a name the field keeps for a screen reader (W for Width). A long
 * name takes the whole row of a two column grid.
 */
export function NumberField({
  label,
  short,
  value,
  onCommit,
  control,
  also,
  disabled,
  doc,
  step = 1,
  min,
  max,
  unit,
}: {
  label: string;
  short?: string;
  value: number | undefined;
  onCommit: (value: number) => void;
  control: string;
  also?: ReadonlyArray<string>;
  disabled?: boolean;
  doc?: string;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  /* Enter commits and blurs in one event; the ref is cleared before the write, so the blur's
     commit finds nothing and one typed number is one write */
  const draftRef = useRef<string | null>(null);
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const commit = () => {
    const typed = draftRef.current;
    if (typed === null) return;
    draftRef.current = null;
    const n = Number(typed);
    setDraft(null);
    if (Number.isFinite(n) && n !== value) onCommit(clamp(n));
  };
  /* the window API's set() writes the value and fires the DOM's change event, which commits */
  const input = useRef<HTMLInputElement>(null);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => {
    const el = input.current;
    if (el === null) return;
    const onNativeChange = () => commitRef.current();
    el.addEventListener('change', onNativeChange);
    return () => el.removeEventListener('change', onNativeChange);
  }, []);
  const tip = tipProps({ name: label, ...(doc === undefined ? {} : { doc }), key: 'Enter' });
  return (
    <label
      className={cn(
        'ts-fo-field',
        short === undefined && label.length > SHORT_NAME && 'is-long',
        disabled && 'is-disabled',
      )}
    >
      <span className="ts-fo-field-label">{short ?? label}</span>
      <span className="ts-fo-field-box">
        <input
          ref={input}
          type="text"
          inputMode="decimal"
          value={draft ?? (value === undefined ? '' : String(Math.round(value * 100) / 100))}
          aria-label={label}
          data-control={control}
          {...alsoProps(also)}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          {...tip}
          onChange={(event) => {
            draftRef.current = event.target.value;
            setDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            tip.onKeyDown(event);
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              draftRef.current = null;
              setDraft(null);
              event.currentTarget.blur();
            } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              const typed = draftRef.current;
              const base = typed === null ? (value ?? 0) : Number(typed) || 0;
              const next = clamp(base + (event.key === 'ArrowUp' ? step : -step));
              draftRef.current = null;
              setDraft(null);
              onCommit(Math.round(next * 100) / 100);
            }
          }}
          onBlur={(event) => {
            tip.onBlur(event);
            commit();
          }}
        />
        {unit !== undefined ? <span className="ts-fo-field-unit">{unit}</span> : null}
      </span>
    </label>
  );
}

/** Where a slider's fill starts and ends, 0 to 1: from the low end, or from zero when signed. */
export function sliderFill(value: number, min: number, max: number): CSSProperties {
  const at = (n: number) => (max > min ? Math.min(1, Math.max(0, (n - min) / (max - min))) : 0);
  const origin = at(min < 0 && max > 0 ? 0 : min);
  const here = at(value);
  return { '--lo': Math.min(origin, here), '--hi': Math.max(origin, here) } as CSSProperties;
}

/** True when the thumb would stand on the slider's name, `letters` long, in a pill of the panel. */
export function sliderUnderName(value: number, min: number, max: number, letters: number): boolean {
  const at = max > min ? (value - min) / (max - min) : 0;
  return at > 0.03 && at * 194 < 16 + letters * 6.6;
}

/**
 * A slider that fills its pill, its name and its number inside: the slider commits on release and
 * calls `onPreview` on the way, the number commits on Enter.
 */
export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  onCommit,
  onPreview,
  control,
  disabled,
  doc,
  unit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (value: number) => void;
  onPreview?: (value: number) => void;
  control: string;
  disabled?: boolean;
  doc?: string;
  unit?: string;
}) {
  const [live, setLive] = useState<number | null>(null);
  /* the commit on the release reads the ref: a click on the track sets the value and releases in
     one event turn, before the state is drawn */
  const liveRef = useRef<number | null>(null);
  const update = (next: number | null) => {
    liveRef.current = next;
    setLive(next);
  };
  const commit = () => {
    const next = liveRef.current;
    if (next !== null && next !== value) onCommit(next);
    update(null);
  };
  const shown = live ?? value;
  const tip = tipProps({ name: label, ...(doc === undefined ? {} : { doc }) });
  return (
    <div
      className={cn(
        'ts-fo-slider',
        disabled && 'is-disabled',
        sliderUnderName(shown, min, max, label.length) && 'is-under',
      )}
    >
      <span className="ts-fo-field-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={shown}
        aria-label={label}
        aria-valuetext={`${shown}${unit ?? ''}`}
        data-control={`${control}.slider`}
        disabled={disabled}
        style={sliderFill(shown, min, max)}
        {...tip}
        onChange={(event) => {
          const next = Number(event.target.value);
          update(next);
          onPreview?.(next);
        }}
        onPointerDown={() => {
          /* a drag that ends past the track still commits: the document sees its release */
          document.addEventListener('pointerup', commit, { once: true });
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={(event) => {
          tip.onBlur(event);
          commit();
        }}
      />
      <NumberField
        label={`${label} value`}
        value={shown}
        onCommit={onCommit}
        control={control}
        disabled={disabled}
        step={step}
        min={min}
        max={max}
        unit={unit}
      />
    </div>
  );
}

export type ToggleOption<T extends string> = {
  value: T;
  label: string;
  icon?: IconName;
  /** letters drawn in place of the name where the sprite has no glyph for it */
  glyph?: string;
  doc?: string;
  disabled?: boolean;
};

/** A row of toggle buttons: one pressed at a time (`radio`) or several (`multi`). */
export function ToggleRow<T extends string>({
  label,
  options,
  pressed,
  onToggle,
  control,
  disabled,
  mode = 'radio',
}: {
  label: string;
  options: ReadonlyArray<ToggleOption<T>>;
  pressed: ReadonlySet<T> | T | undefined;
  onToggle: (value: T) => void;
  control: string;
  disabled?: boolean;
  mode?: 'radio' | 'multi';
}) {
  const isOn = (value: T) => (pressed instanceof Set ? pressed.has(value) : pressed === value);
  return (
    <div
      className={cn('ts-fo-toggles', mode === 'multi' && 'is-keys')}
      role={mode === 'radio' ? 'radiogroup' : 'group'}
      aria-label={label}
      data-control={control}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role={mode === 'radio' ? 'radio' : undefined}
          aria-checked={mode === 'radio' ? isOn(option.value) : undefined}
          aria-pressed={mode === 'multi' ? isOn(option.value) : undefined}
          aria-label={
            option.icon === undefined && option.glyph === undefined ? undefined : option.label
          }
          aria-disabled={disabled || option.disabled ? true : undefined}
          className={cn(
            'pt-ib ts-fo-toggle',
            option.icon !== undefined && 'pt-icon',
            isOn(option.value) && 'is-on',
            (disabled || option.disabled) && 'is-disabled',
          )}
          data-control={`${control}.${option.value}`}
          onClick={() => {
            if (disabled || option.disabled) return;
            onToggle(option.value);
          }}
          {...tipProps({
            name: option.label,
            ...(option.doc === undefined ? {} : { doc: option.doc }),
          })}
        >
          {option.icon !== undefined ? (
            <Icon name={option.icon} />
          ) : (
            <span className="pt-lb">{option.glyph ?? option.label}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** The shared dropdown as a pill with its name inside; `short` is the name drawn. */
export function SelectField<T extends string>({
  label,
  short,
  nameClass,
  value,
  options,
  onChange,
  control,
  also,
  disabled,
  doc,
}: {
  label: string;
  short?: string;
  /** a class the name also carries */
  nameClass?: string;
  value: T;
  options: SelectProps<T>['options'];
  onChange: (value: T) => void;
  control: string;
  also?: ReadonlyArray<string>;
  disabled?: boolean;
  doc?: string;
}) {
  return (
    <label
      className={cn('ts-fo-field is-select', disabled && 'is-disabled')}
      style={{ '--name': (short ?? label).length } as CSSProperties}
      {...alsoProps(also)}
    >
      <span className={cn('ts-fo-field-label', nameClass)}>{short ?? label}</span>
      <Select<T>
        className="ts-fo-select"
        value={value}
        options={options}
        label={label}
        control={control}
        disabled={disabled}
        onChange={onChange}
        tip={{ name: label, ...(doc === undefined ? {} : { doc }) }}
      />
    </label>
  );
}

/** A property nobody edits here: its name and its value in the same pill. */
export function ValueField({
  label,
  value,
  control,
  doc,
}: {
  label: string;
  value: string | number;
  control?: string;
  doc?: string;
}) {
  return (
    <div
      className="ts-fo-field is-value"
      {...tipProps({ name: `${label}: ${value}`, ...(doc === undefined ? {} : { doc }) })}
    >
      <span className="ts-fo-field-label">{label}</span>
      <span className="ts-fo-value" {...(control === undefined ? {} : { 'data-control': control })}>
        {value}
      </span>
    </div>
  );
}

/** A radio list, one row per option; a note says why a row is off. */
export function RadioList<T extends string>({
  label,
  value,
  options,
  onChange,
  control,
  disabled,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{
    value: T;
    label: string;
    doc?: string;
    disabled?: boolean;
    note?: string;
  }>;
  onChange: (value: T) => void;
  control: string;
  disabled?: boolean;
}) {
  return (
    <div className="ts-fo-radios" role="radiogroup" aria-label={label} data-control={control}>
      {options.map((option) => (
        <label
          key={option.value}
          className={cn('ts-fo-radio', (disabled || option.disabled) && 'is-disabled')}
          {...tipProps({
            name: option.label,
            ...(option.doc === undefined ? {} : { doc: option.doc }),
          })}
        >
          <input
            type="radio"
            name={control}
            value={option.value}
            checked={value === option.value}
            disabled={disabled || option.disabled}
            data-control={`${control}.${option.value}`}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
          {option.note !== undefined ? <span className="ts-fo-note">{option.note}</span> : null}
        </label>
      ))}
    </div>
  );
}

/** A switch with its name; `short` is the name drawn. */
export function CheckField({
  label,
  short,
  checked,
  onChange,
  control,
  disabled,
  doc,
}: {
  label: string;
  short?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  control: string;
  disabled?: boolean;
  doc?: string;
}) {
  return (
    <label
      className={cn('ts-fo-check', disabled && 'is-disabled')}
      {...tipProps({ name: short ?? label, ...(doc === undefined ? {} : { doc }) })}
    >
      <span>{short ?? label}</span>
      <input
        type="checkbox"
        className="pt-switch"
        aria-label={short === undefined ? undefined : label}
        checked={checked}
        disabled={disabled}
        data-control={control}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

/** The custom colour of a colour row: a chip of the colour in use beside its hex digits. */
export function HexField({
  chip,
  value,
  placeholder,
  label,
  control,
  disabled,
  onChange,
  onEnter,
  onLeave,
  tip: words,
}: {
  chip: string | undefined;
  value: string;
  placeholder: string;
  label: string;
  control: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  onEnter: () => void;
  onLeave?: () => void;
  tip?: TipInput;
}) {
  /* Escape leaves the field without writing what was typed */
  const left = useRef(false);
  const tip = tipProps(
    words ?? { name: label, doc: 'Six hex digits; Enter applies', key: 'Enter' },
  );
  return (
    <span className="pt-field ts-fo-hex">
      <span
        className="ts-fo-hex-chip"
        aria-hidden="true"
        {...(chip === undefined ? {} : { style: { '--swatch': chip } as CSSProperties })}
      />
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        data-control={control}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        {...tip}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          tip.onKeyDown(event);
          if (event.key === 'Enter') {
            event.preventDefault();
            onEnter();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (value !== '') onChange('');
            left.current = true;
            event.currentTarget.blur();
          }
        }}
        onBlur={(event) => {
          tip.onBlur(event);
          if (!left.current) onLeave?.();
          left.current = false;
        }}
      />
    </span>
  );
}

/** The palette swatches in a row with None and a hex field; `current` undefined reads None. */
export function ColorRow({
  label,
  short,
  current,
  onPick,
  control,
  disabled,
  allowNone = true,
  doc,
}: {
  label: string;
  short?: string;
  current: Color | undefined;
  onPick: (value: Color | null) => void;
  control: string;
  disabled?: boolean;
  allowNone?: boolean;
  doc?: string;
}) {
  const [hex, setHex] = useState('');
  const deckColors = useDeckTokens();
  return (
    <div className={cn('ts-fo-colors', disabled && 'is-disabled')} data-control={control}>
      <span
        className="ts-fo-field-label"
        {...tipProps({ name: label, ...(doc === undefined ? {} : { doc }) })}
      >
        {short ?? label}
      </span>
      <div className="ts-fo-swatches" role="radiogroup" aria-label={label}>
        {allowNone ? (
          <button
            type="button"
            role="radio"
            aria-checked={current === undefined}
            aria-label="None"
            className={cn('pt-swatch ts-fo-swatch is-none', current === undefined && 'is-on')}
            data-control={`${control}.none`}
            disabled={disabled}
            onClick={() => onPick(null)}
            {...tipProps({ name: 'None' })}
          />
        ) : null}
        {COLOR_TOKENS.map((token) => (
          <button
            key={token}
            type="button"
            role="radio"
            aria-checked={current === token}
            aria-label={COLOR_LABELS[token]}
            className={cn('pt-swatch ts-fo-swatch', current === token && 'is-on')}
            style={{ '--swatch': swatchPaint(token, deckColors) } as CSSProperties}
            data-control={`${control}.${token}`}
            disabled={disabled}
            onClick={() => onPick(token)}
            {...tipProps({ name: COLOR_LABELS[token] })}
          />
        ))}
      </div>
      <HexField
        chip={current === undefined ? undefined : swatchPaint(current, deckColors)}
        value={hex}
        placeholder={current !== undefined && isHexColor(current) ? current : '#rrggbb'}
        label={`${label} custom`}
        control={`${control}.hex`}
        disabled={disabled}
        onChange={setHex}
        onEnter={() => {
          const value = hex.trim().startsWith('#') ? hex.trim() : `#${hex.trim()}`;
          if (isHexColor(value)) {
            onPick(value);
            setHex('');
          }
        }}
      />
    </div>
  );
}

/** A name over a control the section draws itself. */
export function Row({
  label,
  children,
  doc,
}: {
  label: string;
  children: ReactNode;
  doc?: string;
}) {
  return (
    <div className="ts-fo-row">
      <span
        className="ts-fo-field-label"
        {...tipProps({ name: label, ...(doc === undefined ? {} : { doc }) })}
      >
        {label}
      </span>
      {children}
    </div>
  );
}

/** A property whose choices open under it: the pill names it, shows what is chosen and unfolds. */
export function DisclosureField({
  label,
  value,
  open,
  onToggle,
  control,
  disabled,
  doc,
}: {
  label: string;
  value: string;
  open: boolean;
  onToggle: () => void;
  control: string;
  disabled?: boolean;
  doc?: string;
}) {
  return (
    <button
      type="button"
      className={cn('ts-fo-field is-disclosure', open && 'is-open', disabled && 'is-disabled')}
      aria-expanded={open}
      aria-disabled={disabled ? true : undefined}
      data-control={control}
      onClick={() => {
        if (!disabled) onToggle();
      }}
      {...tipProps({ name: label, ...(doc === undefined ? {} : { doc }) })}
    >
      <span className="ts-fo-field-label">{label}</span>
      <span className="ts-fo-value">{value}</span>
      <Icon name="chevron-down" />
    </button>
  );
}

/** A plain sentence under a control. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="ts-fo-note">{children}</p>;
}

/** A text button in the panel grammar. */
export function PanelButton({
  label,
  onClick,
  control,
  disabled,
  doc,
  icon,
  pressed,
}: {
  label: string;
  onClick: (anchor: HTMLElement) => void;
  control: string;
  disabled?: boolean;
  doc?: string;
  icon?: IconName;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn('pt-ib ts-fo-button', pressed && 'is-on', disabled && 'is-disabled')}
      aria-disabled={disabled ? true : undefined}
      aria-pressed={pressed}
      data-control={control}
      onClick={(event) => {
        if (disabled) return;
        onClick(event.currentTarget);
      }}
      {...tipProps({ name: label, ...(doc === undefined ? {} : { doc }) })}
    >
      {icon !== undefined ? <Icon name={icon} /> : null}
      <span className="pt-lb">{label}</span>
    </button>
  );
}
