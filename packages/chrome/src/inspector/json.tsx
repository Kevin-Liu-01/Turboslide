import { useState } from 'react';
import type { KeyboardEvent } from 'react';

import { tooltipKey } from '../menus/chords';
import { detectPlatform } from '../menus/platform';
import { Select } from '../Select';
import { tipProps } from '../Tooltip';
import type { ControlProps } from './props';
import { optionLabel, optionValue } from './props';

import './json.css';

/**
 * A structured field as JSON: a layout ratio, a split head, the weights of a specimen, row heights,
 * tags. With a snap the common forms are a dropdown and Custom reveals the JSON field for the rest;
 * without one the JSON field stands alone. The field commits on Cmd Enter, Ctrl Enter or blur; text
 * that does not parse is kept in the field with a note and never written.
 */
/** Cmd Enter or Ctrl Enter commits the field; the handler below takes either modifier. */
const COMMIT_KEY = { mac: 'Cmd+Enter', win: 'Ctrl+Enter' };

function show(value: unknown): string {
  return value === undefined ? '' : JSON.stringify(value);
}

/** The snap value a field's current value is, or `custom` when it is not one of them. */
export function pickOf(
  value: unknown,
  options: ReadonlyArray<string | number> | undefined,
): string {
  if (value === undefined) return '';
  if (options?.some((option) => option === value)) return String(value);
  /* a body alignment { align: 'center' } or a head { cols: '5/7' } names its snap through its one
     value */
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const inner = Object.values(value as Record<string, unknown>);
    const first = inner[0];
    if (inner.length === 1 && options?.some((option) => option === first)) return String(first);
  }
  return 'custom';
}

export type JsonControlProps = ControlProps & {
  /** Custom was chosen, so the field shows; the row holds it, since the field takes its full width */
  custom: boolean;
  onCustom: (open: boolean) => void;
};

export function JsonControl({ spec, onChange, disabled, custom, onCustom }: JsonControlProps) {
  const options = spec.options;
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picked = pickOf(spec.value, options);
  const showField = options === undefined || custom || picked === 'custom';
  const shown = draft ?? show(spec.value);

  const commit = () => {
    if (draft === null) return;
    const text = draft.trim();
    if (text === '') {
      setDraft(null);
      setError(null);
      if (spec.optional) onChange(undefined);
      return;
    }
    try {
      const value: unknown = JSON.parse(text);
      setDraft(null);
      setError(null);
      onChange(value);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Invalid JSON');
    }
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(null);
      setError(null);
      event.currentTarget.blur();
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      commit();
    }
  };

  const commitKey = tooltipKey(COMMIT_KEY, detectPlatform());
  const fieldTip = tipProps({
    name: `${spec.inspector.label} as JSON`,
    doc: spec.inspector.help ?? 'A JSON value; Cmd Enter or Ctrl Enter commits, Escape restores.',
    /* the commit chord as this keyboard writes it, through the chord grammar */
    ...(commitKey === undefined ? {} : { key: commitKey }),
  });

  return (
    <span className="ts-ctl-json">
      {options !== undefined ? (
        <Select
          size={showField ? 'field' : 'compact'}
          className="ts-ctl-json-form"
          label={showField ? `${spec.label} form` : spec.label}
          control={showField ? `${spec.control}.form` : spec.control}
          value={picked}
          options={[
            ...(spec.optional || picked === '' ? [{ value: '', label: 'None' }] : []),
            ...options.map((option) => ({ value: String(option), label: optionLabel(option) })),
            { value: 'custom', label: 'Custom' },
          ]}
          disabled={disabled}
          tip={{
            name: spec.inspector.label,
            doc: spec.inspector.help ?? 'One of the common forms, or Custom for a JSON value.',
          }}
          onChange={(raw) => {
            if (raw === 'custom') {
              onCustom(true);
              return;
            }
            onCustom(false);
            setDraft(null);
            setError(null);
            if (raw === '') onChange(undefined);
            else onChange(optionValue(raw, options));
          }}
        />
      ) : null}
      {showField ? (
        <textarea
          className="pt-field ts-ctl-json-field"
          rows={1}
          aria-label={spec.label}
          data-control={spec.control}
          value={shown}
          placeholder={spec.optional ? 'none' : undefined}
          aria-invalid={error !== null}
          disabled={disabled}
          spellCheck={false}
          {...fieldTip}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => {
            fieldTip.onBlur(event);
            commit();
          }}
          onKeyDown={(event) => {
            fieldTip.onKeyDown(event);
            onKey(event);
          }}
        />
      ) : null}
      {error ? (
        <span className="ts-ctl-json-error" role="status">
          {error}
        </span>
      ) : null}
    </span>
  );
}
