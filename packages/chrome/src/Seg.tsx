import { useLayoutEffect, useRef, useState } from 'react';

import type { IconName } from './icons';
import { useMountEffect } from './lib/useMountEffect';
import { ToolButton } from './ToolButton';

import './Seg.css';

/**
 * The segmented control, ported from Prototemplate/src/components/viewer/Seg.tsx
 * (SPEC 2.2: role group, one shared indicator span moved with translateX and
 * scaleX, the active option's text in paper). A ruled group of ToolButtons
 * with one active option, generic over its value type so it serves the view
 * modes, the sidebar's density toggle, the editor's Edit | View pair (SPEC
 * 6.3), the Export menu's options and the inspector's enum controls. A click
 * on the active option is a no-op by default: in a menu or an inspector a
 * repeated click is a confirmation, not a request for the first option
 * (measured in the M5 verification: confirming Native and Light in the Export
 * menu exported flatten in both themes). The ported return to the first option
 * on a click of the active non-first one is the `toggle` prop, which the view
 * mode seg and the density seg pass. A click lets go of focus afterwards: the
 * reader's attention moves to the stage, and a focus ring left on the clicked
 * option would read as a second selection.
 *
 * The active fill is one indicator shared by every option (directive 7.4):
 * an absolutely positioned span under the buttons, moved with a transform
 * (translateX for its place, scaleX for its width, so nothing lays out
 * while it slides) over the slide duration. Its geometry is measured from
 * the active option in a layout effect, so the first paint already shows it
 * in place, and re-measured whenever the group's box changes (the toolbar's
 * label collapse, a font load). Until the first measurement the active
 * option fills itself (tokens.css, the :not(.has-ind) rule).
 */
export type SegOption<T extends string> = {
  value: T;
  label: string;
  icon?: IconName;
  /** tooltip naming the key, as in 'Every slide as a grid (G)' (Tooltip.tsx reads it) */
  title: string;
  /** one sentence for the tooltip when the title is the name alone */
  doc?: string;
};

export type SegProps<T extends string> = {
  options: readonly SegOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** the group's accessible name, as in 'View' */
  label: string;
  /** icon squares with the label as the accessible name; the sidebar's density toggle */
  iconOnly?: boolean;
  className?: string;
  /** the data-control prefix for the options: `view.mode` gives `view.mode.grid` */
  control?: string;
  /**
   * the ported behaviour: a click on the active non-first option returns to the first (the view
   * modes, where Grid again means back to the slide); off, a click on the active option changes
   * nothing
   */
  toggle?: boolean;
};

/** The thumb's distance from the group's left and right edges, in CSS pixels. */
type Indicator = { x: number; r: number };

function letGo(): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.closest('.pt-seg')) focused.blur();
}

/** The active option's box inside the group, or null while no option is on. */
function measure(group: HTMLElement): Indicator | null {
  const on = group.querySelector<HTMLElement>('.pt-ib.is-on');
  if (!on) return null;
  return { x: on.offsetLeft, r: group.clientWidth - on.offsetLeft - on.offsetWidth };
}

export function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
  iconOnly = false,
  className,
  control,
  toggle = false,
}: SegProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState<Indicator | null>(null);

  const first = options[0]?.value;
  const pick = (next: T) => {
    if (next !== value) onChange(next);
    else if (toggle && first !== undefined && next !== first) onChange(first);
    letGo();
  };

  const place = () => {
    const group = root.current;
    if (!group) return;
    const next = measure(group);
    setInd((prev) => (prev && next && prev.x === next.x && prev.r === next.r ? prev : next));
  };

  /* before paint, on every change of the active option or the option set */
  /* place reads the DOM, not state, so the option set is the only dependency that matters */
  useLayoutEffect(place, [value, options, iconOnly]);

  /* and whenever the group's box changes: the toolbar collapsing its labels
     moves every option, and a late font load can change their widths */
  useMountEffect(() => {
    const group = root.current;
    if (!group || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(place);
    observer.observe(group);
    return () => observer.disconnect();
  });

  const classes = ['pt-seg', ind ? 'has-ind' : '', className ?? ''].filter(Boolean).join(' ');

  return (
    <div ref={root} className={classes} role="group" aria-label={label}>
      {ind ? (
        <span
          className="pt-seg-ind"
          aria-hidden="true"
          style={{ clipPath: `inset(3px ${ind.r}px 3px ${ind.x}px round var(--pt-seg-r))` }}
        />
      ) : null}
      {options.map((option) => (
        <ToolButton
          key={option.value}
          icon={option.icon}
          label={iconOnly ? undefined : option.label}
          ariaLabel={iconOnly ? option.label : undefined}
          title={option.title}
          doc={option.doc}
          pressed={option.value === value}
          control={control ? `${control}.${option.value}` : undefined}
          onClick={() => pick(option.value)}
        />
      ))}
    </div>
  );
}
