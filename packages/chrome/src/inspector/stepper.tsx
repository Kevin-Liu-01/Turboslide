import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { ToolButton } from '../ToolButton';
import { tipProps } from '../Tooltip';
import type { ControlProps } from './props';

import './stepper.css';

/**
 * A number with its minus and plus: with a snap annotation the buttons walk the set, without one
 * they step by one. The field between them is a native number input that carries the label and
 * data-control. A typed value commits on the DOM's change event, which the browser fires on Enter
 * or on blur after an edit and which the window API's set() dispatches, so a typed value and an
 * agent's value land in one onChange; clearing an optional field removes it. The listener is
 * native because React's onChange cannot tell change from input.
 */
export function StepperControl({
  spec,
  onChange,
  disabled,
  unit,
}: ControlProps & { unit?: string }) {
  const options = (spec.options ?? []).filter(
    (option): option is number => typeof option === 'number',
  );
  const current = typeof spec.value === 'number' ? spec.value : undefined;
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const step = (direction: -1 | 1) => {
    if (disabled) return;
    if (options.length > 0) {
      if (current === undefined) {
        onChange(direction > 0 ? options[0] : options[options.length - 1]);
        return;
      }
      /* the nearest option in the direction, so a value off the set still walks onto it */
      const sorted = [...options].sort((a, b) => a - b);
      const next =
        direction > 0
          ? sorted.find((option) => option > current)
          : [...sorted].reverse().find((option) => option < current);
      if (next !== undefined) onChange(next);
      return;
    }
    onChange((current ?? 0) + direction);
  };

  /* the value the last commit wrote, until the document carries it: the browser fires the change
     event on Enter and again on the blur after it, and one typed value is one write */
  const written = useRef<number | undefined | null>(null);
  if (written.current !== null && written.current === current) written.current = null;
  const commit = (raw: string) => {
    setDraft(null);
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (spec.optional && current !== undefined && written.current !== undefined) {
        written.current = undefined;
        onChange(undefined);
      }
      return;
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value === current) return;
    if (written.current !== null && written.current === value) return;
    written.current = value;
    onChange(value);
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;

  /* the DOM's change event, bound once to the input; the handler reads the latest commit */
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const onNativeChange = () => commitRef.current(el.value);
    el.addEventListener('change', onNativeChange);
    return () => el.removeEventListener('change', onNativeChange);
  }, []);

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(null);
      /* the field shows the document's value again before it blurs, so the blur fires no change */
      event.currentTarget.value = current === undefined ? '' : String(current);
      event.currentTarget.blur();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      step(event.key === 'ArrowUp' ? 1 : -1);
    }
  };

  const shown = draft ?? (current === undefined ? '' : String(current));
  const fieldTip = tipProps({
    name: spec.inspector.label,
    doc:
      spec.inspector.help ??
      (options.length > 0
        ? `Type a value or step through ${options.length} set values; Enter commits.`
        : 'Type a value; Enter commits, up and down arrows step by one.'),
    key: 'Enter',
  });

  return (
    <span className="ts-ctl-stepper">
      <ToolButton
        title={`${spec.inspector.label} down`}
        doc={options.length > 0 ? 'The previous value of the set.' : 'One less.'}
        ariaLabel={`${spec.label} down`}
        className="ts-ctl-step"
        onClick={() => step(-1)}
        control={`${spec.control}.down`}
      >
        {/* an en dash: the minus sign is in the face's second file, which this alone would fetch */}
        <span aria-hidden="true">–</span>
      </ToolButton>
      <input
        ref={input}
        className="ts-ctl-number"
        type="number"
        inputMode="decimal"
        aria-label={spec.label}
        data-control={spec.control}
        value={shown}
        placeholder={spec.optional ? 'None' : undefined}
        disabled={disabled}
        {...fieldTip}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          fieldTip.onKeyDown(event);
          onKey(event);
        }}
      />
      {unit !== undefined && shown !== '' ? (
        <span className="ts-ctl-unit" aria-hidden="true">
          {unit}
        </span>
      ) : null}
      <ToolButton
        title={`${spec.inspector.label} up`}
        doc={options.length > 0 ? 'The next value of the set.' : 'One more.'}
        ariaLabel={`${spec.label} up`}
        className="ts-ctl-step"
        onClick={() => step(1)}
        control={`${spec.control}.up`}
      >
        <span aria-hidden="true">+</span>
      </ToolButton>
    </span>
  );
}
