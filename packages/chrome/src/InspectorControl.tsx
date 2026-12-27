import { useState } from 'react';

import type { Finding } from '@turboslide/schema/findings';

import { Icon } from './icons';
import type { ControlSpec } from './inspector/generate';
import { AssetControl } from './inspector/asset';
import { CheckControl } from './inspector/check';
import { IconControl } from './inspector/icon';
import { JsonControl, pickOf } from './inspector/json';
import { LintMark } from './inspector/lint-mark';
import { PaletteControl } from './inspector/palette';
import { PositionControl } from './inspector/position';
import type { ControlContext } from './inspector/props';
import { controlIcon } from './inspector/sections';
import { SegControl } from './inspector/seg';
import { SelectControl } from './inspector/select';
import { StepperControl } from './inspector/stepper';
import { TextControl } from './inspector/text';
import { TypographyControl } from './inspector/typography';
import { cn } from './lib/cn';
import { tipProps } from './Tooltip';

import './InspectorControl.css';

/**
 * One property of the inspector: its name, the control its kind names, the lint marks of the
 * findings that name it, and the validation note when a value did not parse. A short value sits in
 * one pill with its name; text, colours and structures take the row under the name. The row
 * validates every value against the field's schema before it reports it, so a control emits only
 * values the reducer accepts.
 */
export type InspectorControlProps = {
  spec: ControlSpec;
  /** the validated value, or undefined to remove the field */
  onChange: (value: unknown) => void;
  context?: ControlContext;
  disabled?: boolean;
  /** the findings of the row's owner (the block or the slide); the ones naming this path show as marks */
  findings?: ReadonlyArray<Finding>;
  /** the row draws no glyph before its label (Format options) */
  plain?: boolean;
  /** a section or the control's own parts already name the row: its name is for a screen reader */
  unnamed?: boolean;
};

/** `list: Key 1` reads `Key 1` in the row; the full label stays on the control. */
export function rowLabel(spec: ControlSpec): string {
  return spec.label.replace(/^[^:]+:\s*/, '');
}

function shown(value: unknown): string {
  if (value === undefined) return 'None';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

/** The findings that name a control's path, or a path under it (a composite's fields). */
export function findingsForPath(
  findings: ReadonlyArray<Finding> | undefined,
  path: string,
): Finding[] {
  if (findings === undefined) return [];
  return findings.filter(
    (finding) =>
      finding.path !== undefined && (finding.path === path || finding.path.startsWith(`${path}/`)),
  );
}

/** The kinds that take the full row width, their control under the label. */
const WIDE_KINDS: ReadonlySet<ControlSpec['kind']> = new Set([
  'text',
  'textarea',
  'asset',
  'json',
  'color',
  'typography',
  'position',
  'seg',
]);

export function InspectorControl({
  spec,
  onChange,
  context,
  disabled,
  findings,
  plain = false,
  unnamed = false,
}: InspectorControlProps) {
  const [error, setError] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);

  const change = (value: unknown) => {
    if (value === undefined) {
      if (!spec.optional) {
        setError('This field is required');
        return;
      }
      setError(null);
      onChange(undefined);
      return;
    }
    const parsed = spec.schema.safeParse(value);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      setError(first === undefined ? 'Invalid value' : first.message);
      return;
    }
    setError(null);
    onChange(parsed.data);
  };

  const props = { spec, onChange: change, context, disabled };
  let control;
  switch (spec.kind) {
    case 'seg':
      control = <SegControl {...props} />;
      break;
    case 'select':
      control = <SelectControl {...props} />;
      break;
    case 'stepper':
    case 'number':
      control = <StepperControl {...props} />;
      break;
    case 'check':
      control = <CheckControl {...props} />;
      break;
    case 'text':
    case 'textarea':
      control = <TextControl {...props} />;
      break;
    case 'icon':
      control = <IconControl {...props} />;
      break;
    case 'asset':
      control = <AssetControl {...props} />;
      break;
    case 'color':
      control = <PaletteControl {...props} />;
      break;
    case 'typography':
      control = <TypographyControl {...props} />;
      break;
    case 'position':
      control = <PositionControl {...props} />;
      break;
    case 'json':
      control = <JsonControl {...props} custom={custom} onCustom={setCustom} />;
      break;
    case 'readonly':
      control = (
        <span className="ts-insp-value" aria-label={spec.label} data-control={spec.control}>
          {shown(spec.value)}
        </span>
      );
      break;
  }

  /* a structure on one of its common forms is a dropdown in the row, as an enum is */
  const formed =
    spec.kind === 'json' &&
    spec.options !== undefined &&
    !custom &&
    pickOf(spec.value, spec.options) !== 'custom';
  const wide = WIDE_KINDS.has(spec.kind) && !formed;
  const marks = findingsForPath(findings, spec.path);
  const label = rowLabel(spec);
  const doc = spec.inspector.help ?? `${label} of the ${spec.label.split(':')[0] ?? 'object'}.`;

  return (
    <div
      className={cn(
        'ts-insp-row',
        `is-${spec.kind}`,
        wide && 'is-wide',
        plain && 'is-plain',
        unnamed && marks.length === 0 && 'is-unnamed',
      )}
      data-path={spec.path}
    >
      <span
        className="ts-insp-label"
        tabIndex={-1}
        {...tipProps({ name: label, doc: `${doc} (${spec.path})` })}
      >
        {plain ? null : (
          <span className="ts-insp-label-icon" aria-hidden="true">
            <Icon name={controlIcon(spec)} size={14} />
          </span>
        )}
        <span className="ts-insp-label-text">{label}</span>
        {marks.length > 0 ? (
          <span className="ts-insp-marks">
            {marks.map((finding) => (
              <LintMark
                key={finding.id}
                rule={finding.rule}
                severity={finding.severity}
                proposal={finding.proposal}
              />
            ))}
          </span>
        ) : null}
      </span>
      <div className="ts-insp-field">{control}</div>
      {error ? (
        <span className="ts-insp-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
