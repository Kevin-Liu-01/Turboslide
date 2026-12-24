import { useId } from 'react';

import { DEFAULT_FONT_ID, isFontId } from '@turboslide/schema/fonts';
import {
  NUMERALS_SENTENCE,
  NUMERALS_UNAVAILABLE,
  WEIGHT_CAP,
  isLadderSize,
} from '@turboslide/schema/typography';
import { hasTabularFigures } from '@turboslide/render/fonts';

import { familyLabel } from '../font-picker-model';
import { tipProps } from '../Tooltip';
import { compositeControls } from './generate';
import type { ControlSpec } from './generate';
import { LintMark } from './lint-mark';
import { optionLabel } from './props';
import type { ControlProps } from './props';
import { SegControl } from './seg';
import { SelectControl } from './select';
import { StepperControl } from './stepper';

import './typography.css';

/**
 * The Typography object as one control: a pill per field of the object, with its label, its
 * tooltip from the field's help and the control the field's own annotation asks for. Every change
 * writes the whole object in one block.set; clearing the last field removes it. The 500 cap is a
 * lint mark (type/weight-cap) beside the weight and a size off the ladder a mark (type/ladder)
 * beside the size, never a hard block.
 *
 * The Tabular figures row (`numerals`) is a switch that writes `typography.numerals: 'tabular'`
 * and removes the field off. It is disabled when the block's family carries no `tnum`, read from
 * the catalog's flag through @turboslide/render/fonts.
 */
const UNITS: Readonly<Record<string, string>> = { size: 'px', tracking: 'em' };

/** A font by its name, not its id. */
const fontName = (option: string | number): string =>
  typeof option === 'string' && isFontId(option) ? familyLabel(option) : optionLabel(option);

/** The control id of the Tabular figures row. */
export const NUMERALS_CONTROL = 'formatOptions.typography.numerals';

/** The family the row reads its `tnum` flag from: the block's, else the theme's face. */
export function numeralsFamily(current: Readonly<Record<string, unknown>>): string {
  const family = current.family;
  return typeof family === 'string' && isFontId(family) ? family : DEFAULT_FONT_ID;
}

/** True when the Tabular figures row is enabled for a typography object: its face has `tnum`. */
export function numeralsAvailable(current: Readonly<Record<string, unknown>>): boolean {
  const family = numeralsFamily(current);
  return isFontId(family) ? hasTabularFigures(family) : true;
}

export function TypographyControl({ spec, onChange, context, disabled }: ControlProps) {
  const current =
    spec.value !== null && typeof spec.value === 'object'
      ? (spec.value as Record<string, unknown>)
      : {};
  const drawn = context?.typographyDrawn;
  const fields = compositeControls(spec).filter(
    (field) => !drawn?.includes(field.path.split('/').pop() ?? ''),
  );
  /* the row's label names its dropdown to a screen reader, without the block's id */
  const rowIds = useId();

  const write = (key: string, value: unknown) => {
    const next: Record<string, unknown> = { ...current };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(Object.keys(next).length === 0 ? undefined : next);
  };

  const markFor = (field: ControlSpec) => {
    const key = field.path.split('/').pop() ?? '';
    if (key === 'weight' && typeof field.value === 'number' && field.value > WEIGHT_CAP) {
      return (
        <LintMark
          rule="type/weight-cap"
          severity={3}
          proposal={`Display weight is capped at ${WEIGHT_CAP} (DECK-GRAMMAR.md:20); ${field.value} is over it.`}
        />
      );
    }
    if (key === 'size' && typeof field.value === 'number' && !isLadderSize(field.value)) {
      return (
        <LintMark
          rule="type/ladder"
          severity={2}
          proposal={`${field.value} px is not a step of the type ladder (head:59-65).`}
        />
      );
    }
    return null;
  };

  return (
    <span className="ts-ctl-typo" data-control={spec.control}>
      {fields.map((field) => {
        const key = field.path.split('/').pop() ?? '';
        const label = field.inspector.label;
        if (key === 'numerals')
          return (
            <NumeralsRow
              key={field.path}
              field={field}
              current={current}
              disabled={disabled}
              onChange={(value) => write(key, value)}
            />
          );
        const unit = UNITS[key];
        const props = {
          spec: field,
          context,
          disabled,
          onChange: (value: unknown) => write(key, value),
        };
        return (
          <span key={field.path} className="ts-ctl-typo-row" data-field={key}>
            <span
              className="ts-ctl-typo-label"
              id={`${rowIds}${key}`}
              {...tipProps({
                name: label,
                doc:
                  field.inspector.help ?? `${label} of the text; absent keeps the grammar default.`,
              })}
            >
              {label}
            </span>
            <span className="ts-ctl-typo-field">
              {field.kind === 'stepper' || field.kind === 'number' ? (
                <StepperControl {...props} {...(unit === undefined ? {} : { unit })} />
              ) : key === 'family' ? (
                <SelectControl {...props} labelledBy={`${rowIds}${key}`} wordOf={fontName} />
              ) : field.optional ? (
                /* an optional field takes the dropdown with its None row, so a person and set()
                   can clear it */
                <SelectControl {...props} labelledBy={`${rowIds}${key}`} />
              ) : (
                <SegControl {...props} />
              )}
              {markFor(field)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * The Tabular figures row: its label, the sentence that says why it is off on a face without
 * `tnum`, and a native checkbox, so the keyboard and the window API's set(label, boolean) reach it.
 */
function NumeralsRow({
  field,
  current,
  disabled,
  onChange,
}: {
  field: ControlSpec;
  current: Readonly<Record<string, unknown>>;
  disabled?: boolean;
  onChange: (value: unknown) => void;
}) {
  const label = field.inspector.label;
  const available = numeralsAvailable(current);
  const checked = field.value === 'tabular';
  const sentence = available ? NUMERALS_SENTENCE : NUMERALS_UNAVAILABLE;
  const off = disabled === true || !available;
  return (
    <span
      className="ts-ctl-typo-row ts-ctl-typo-numerals"
      data-field="numerals"
      data-available={available ? 'yes' : 'no'}
    >
      <span className="ts-ctl-typo-label ts-ctl-typo-label-stack">
        <span>{label}</span>
        {available ? null : (
          <span className="ts-ctl-typo-sentence" data-control={`${NUMERALS_CONTROL}.sentence`}>
            {sentence}
          </span>
        )}
      </span>
      <span className="ts-ctl-typo-field">
        <label className="ts-ctl-check" {...tipProps({ name: label, doc: sentence, key: 'Space' })}>
          <input
            type="checkbox"
            className="pt-switch"
            aria-label={field.label}
            data-control={NUMERALS_CONTROL}
            checked={checked}
            disabled={off}
            aria-disabled={!available ? true : undefined}
            onChange={(event) => onChange(event.target.checked ? 'tabular' : undefined)}
          />
        </label>
      </span>
    </span>
  );
}
