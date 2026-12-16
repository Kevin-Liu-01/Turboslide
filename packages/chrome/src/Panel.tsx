import type { ReactNode } from 'react';
import { useId, useLayoutEffect, useRef } from 'react';

import { focusReturnTarget, recentMenuRow } from './Dialog';
import { Icon } from './icons';
import { cn } from './lib/cn';
import { hideTooltipUntilInput, tipProps } from './Tooltip';

import './Panel.css';

/**
 * The right panel's frame (gslides-parity SPEC 1.1 "Right panel", R08 B10): 320 px, one slot,
 * a title row with an X that closes it, the body as a scroll region. Themes, Format options,
 * Version history, Check slides, Change history and Pictures and materials are each drawn inside
 * one of these; one panel is open at a time and the control that opened it stays pressed. Lines:
 * the panel owns its left edge in --pt-hair (the seam with the canvas); the title row draws
 * --pt-hair-soft under itself. New in Turboslide (no Prototemplate source).
 *
 * Closing hands the focus back to the control that opened the panel (docs/REBUILD.md R4), the way
 * a dialog does (Dialog.tsx `focusReturnTarget`): the opener while it is in the document, else the
 * menubar button of the menu whose row opened it. Only a focus the panel held, or one the close
 * dropped on the body, goes back; a click that moved the focus elsewhere keeps it there.
 */
export type PanelProps = {
  title: string;
  /** a count after the title (Check slides) */
  count?: number;
  onClose: () => void;
  /** the data-control id of the panel */
  control?: string;
  /** a control at the right of the title row, before the X */
  aside?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function Panel({ title, count, onClose, control, aside, className, children }: PanelProps) {
  const titleId = useId();
  const root = useRef<HTMLElement>(null);
  /* the layout effect's cleanup runs while the panel is still in the document, so it can tell
     whether the focus is inside it */
  useLayoutEffect(() => {
    const el = root.current;
    const active = document.activeElement;
    const opener =
      active instanceof HTMLElement && el !== null && !el.contains(active) ? active : null;
    const row = recentMenuRow();
    return () => {
      if (el === null) return;
      const now = document.activeElement;
      const held = now === null || now === document.body || el.contains(now);
      if (!held) return;
      hideTooltipUntilInput();
      focusReturnTarget(opener, row)?.focus();
    };
  }, []);
  return (
    <aside
      ref={root}
      className={cn('ts-panel ts-chrome', className)}
      aria-labelledby={titleId}
      data-control={control}
      data-panel-title={title}
    >
      <div className="ts-panel-head">
        <h2 id={titleId} className="ts-panel-title">
          {title}
          {count !== undefined ? <span className="ts-panel-count">{count}</span> : null}
        </h2>
        {aside}
        <button
          type="button"
          className="ts-panel-x"
          aria-label={`Close ${title}`}
          data-control={control === undefined ? 'panel.close' : `${control}.close`}
          onClick={onClose}
          {...tipProps({ name: 'Close', doc: `Closes ${title}`, key: 'Esc' })}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="ts-panel-body pt-scroll">{children}</div>
    </aside>
  );
}
