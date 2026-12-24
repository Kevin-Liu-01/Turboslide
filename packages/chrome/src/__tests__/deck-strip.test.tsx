// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DeckStrip, stripClass } from '../DeckStrip';
import { ShellContext } from '../shell-context';
import type { ShellState } from '../shell-context';
import type { ShellItem, ShellSection } from '../shell-data';

// The deck as one line at the foot of the viewer: one piece per slide in paging order, the section
// starts marked, a press and a drag selecting the slide under the pointer, and one slider for
// assistive technology.

const item = (id: string, title: string): ShellItem => ({ id, n: '1', title, kind: 'content' });

const SECTIONS: ShellSection[] = [
  { id: 'a', label: 'Brand', items: [item('one', 'One'), item('two', 'Two')] },
  { id: 'b', label: 'Website', items: [item('three', 'Three'), item('four', 'Four')] },
];

function strip(index: number) {
  const items = SECTIONS.flatMap((section) => section.items);
  const select = vi.fn();
  const state = { items, paged: items, index, total: items.length, select };
  const { container } = render(
    <ShellContext value={state as unknown as ShellState}>
      <DeckStrip sections={SECTIONS} />
    </ShellContext>,
  );
  const line = container.querySelector<HTMLElement>('[data-control="view.strip"]');
  if (!line) throw new Error('the strip has no line');
  line.getBoundingClientRect = () => new DOMRect(100, 0, 400, 24);
  const held = new Set<number>();
  line.setPointerCapture = (id) => void held.add(id);
  line.hasPointerCapture = (id) => held.has(id);
  return { line, select };
}

afterEach(cleanup);

describe('the deck strip', () => {
  it('draws one piece per slide in paging order and marks each later section start', () => {
    const { line } = strip(1);
    const bits = Array.from(line.children);
    expect(bits.map((bit) => bit.getAttribute('data-id'))).toEqual(['one', 'two', 'three', 'four']);
    expect(bits.map((bit) => bit.className)).toEqual([
      'ts-deck-bit is-past',
      'ts-deck-bit is-on',
      'ts-deck-bit is-start',
      'ts-deck-bit',
    ]);
  });

  it('marks nothing past or on when no slide is active', () => {
    expect(stripClass(false, 0, -1)).toBe('ts-deck-bit');
  });

  it('is one slider that names the slide', () => {
    const { line } = strip(2);
    expect(line.getAttribute('role')).toBe('slider');
    expect(line.getAttribute('aria-valuenow')).toBe('3');
    expect(line.getAttribute('aria-valuemax')).toBe('4');
    expect(line.getAttribute('aria-valuetext')).toBe('Slide 3 of 4, Three');
  });

  it('selects the slide under a press, follows a drag, and clamps at the ends', () => {
    const { line, select } = strip(0);
    fireEvent.pointerMove(line, { pointerId: 1, clientX: 450 });
    expect(select).not.toHaveBeenCalled();
    fireEvent.pointerDown(line, { pointerId: 1, button: 0, clientX: 210 });
    fireEvent.pointerMove(line, { pointerId: 1, clientX: 310 });
    fireEvent.pointerMove(line, { pointerId: 1, clientX: 900 });
    expect(select.mock.calls.map(([id]) => id as string)).toEqual(['two', 'three', 'four']);
  });

  it('leaves the slide alone for a press on the current piece', () => {
    const { line, select } = strip(0);
    fireEvent.pointerDown(line, { pointerId: 1, button: 0, clientX: 120 });
    expect(select).not.toHaveBeenCalled();
  });
});
