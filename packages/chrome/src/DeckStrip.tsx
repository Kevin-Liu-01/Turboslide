import type { PointerEvent } from 'react';
import { useRef } from 'react';

import { usePtShell } from './shell-context';
import { previewId } from './shell-data';
import type { ShellSection } from './shell-data';
import { tipProps } from './Tooltip';

import './DeckStrip.css';

/**
 * The deck as one line at the foot of the viewer (docs/redesign/WASH.md 6): a piece for each slide
 * in paging order, with a wider gap where a section starts. The pieces up to the current one are
 * filled, so the line reads the place as well as the deck's shape. A press goes to the slide under
 * the pointer and a drag runs through the deck, one selection per slide it passes; a hover opens
 * the slide's card through the shell's preview layer (`data-preview`).
 *
 * For assistive technology it is one control, a slider over the slide numbers whose value text
 * names the slide. The arrows are the shell's paging keys, which run while the strip has the focus.
 */
export function DeckStrip({ sections }: { sections: readonly ShellSection[] }) {
  const { paged, index, total, select } = usePtShell();
  const strip = useRef<HTMLDivElement>(null);
  const starts = new Set(sections.map((section) => section.items[0]?.id));

  /** The slide under a point along the line, by its share of the width, so a gap has a slide too. */
  const pick = (x: number) => {
    const box = strip.current?.getBoundingClientRect();
    if (!box || box.width === 0 || total === 0) return;
    const at = Math.floor(((x - box.left) / box.width) * total);
    const item = paged[Math.max(0, Math.min(total - 1, at))];
    if (item && item.id !== paged[index]?.id) select(item.id);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pick(event.clientX);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(event.clientX);
  };

  const current = paged[index];
  const tip = tipProps({
    name: 'Slides',
    doc: 'Hover to preview a slide, press to go there, or drag through the deck.',
    key: 'Left and right arrows',
  });
  return (
    <div className="ts-deck-strip">
      <div
        ref={strip}
        className="ts-deck-line"
        role="slider"
        tabIndex={0}
        aria-label="Slides"
        aria-orientation="horizontal"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={Math.max(1, index + 1)}
        aria-valuetext={current ? `Slide ${index + 1} of ${total}, ${current.title}` : undefined}
        data-control="view.strip"
        data-tip={tip['data-tip']}
        aria-description={tip['aria-description']}
        onFocus={tip.onFocus}
        onBlur={tip.onBlur}
        onKeyDown={tip.onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
      >
        {paged.map((item, i) => (
          <span
            key={item.id}
            className={stripClass(starts.has(item.id) && i > 0, i, index)}
            data-id={item.id}
            data-preview={previewId(item)}
          />
        ))}
      </div>
    </div>
  );
}

/** The class list of one piece for the current place `at` (the shell's index, -1 for none). */
export function stripClass(start: boolean, index: number, at: number): string {
  const classes = ['ts-deck-bit'];
  if (start) classes.push('is-start');
  if (index < at) classes.push('is-past');
  if (index === at) classes.push('is-on');
  return classes.join(' ');
}
