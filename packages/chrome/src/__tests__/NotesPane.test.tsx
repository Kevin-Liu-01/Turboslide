// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clampNotesHeight,
  flushHeldNotes,
  heldNotes,
  NOTES_BURST_MS,
  NOTES_DEFAULT_HEIGHT,
  NotesPane,
} from '../NotesPane';
import { hideTooltip, resetTooltipTiming } from '../Tooltip';

// The speaker notes pane (gslides-parity SPEC 8): the prompt, one write per 400 ms pause, the
// write on blur and on a slide change, the handle's drag and keys, the focus key.

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  hideTooltip();
  resetTooltipTiming();
  cleanup();
  vi.useRealTimers();
});

function field(): HTMLTextAreaElement {
  const el = document.querySelector<HTMLTextAreaElement>('[data-control="notes.text"]');
  if (!el) throw new Error('no notes field');
  return el;
}

describe('NotesPane', () => {
  it('shows the prompt, spellcheck on, and writes one slide.set per 400 ms pause', () => {
    const onCommit = vi.fn();
    render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={onCommit}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
      />,
    );
    const area = field();
    expect(area.placeholder).toBe('Click to add speaker notes');
    expect(area.getAttribute('spellcheck')).toBe('true');
    fireEvent.change(area, { target: { value: 'Open with' } });
    fireEvent.change(area, { target: { value: 'Open with the number' } });
    act(() => {
      vi.advanceTimersByTime(NOTES_BURST_MS - 10);
    });
    expect(onCommit).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(20);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith('Open with the number');
    /* a second burst is a second write */
    fireEvent.change(area, { target: { value: 'Open with the number.' } });
    act(() => {
      vi.advanceTimersByTime(NOTES_BURST_MS + 10);
    });
    expect(onCommit).toHaveBeenCalledTimes(2);
    /* nothing new: no write */
    fireEvent.blur(area);
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it("writes on blur and on a slide change, then shows the new slide's notes", () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <NotesPane
        slideId="s1"
        notes="One"
        onCommit={onCommit}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
      />,
    );
    expect(field().value).toBe('One');
    fireEvent.change(field(), { target: { value: 'One more' } });
    fireEvent.blur(field());
    expect(onCommit).toHaveBeenCalledWith('One more');
    fireEvent.change(field(), { target: { value: 'One more line' } });
    rerender(
      <NotesPane
        slideId="s2"
        notes="Two"
        onCommit={onCommit}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
      />,
    );
    expect(onCommit).toHaveBeenLastCalledWith('One more line');
    expect(field().value).toBe('Two');
  });

  /* EditorRoot binds each render's onCommit to the slide it shows (`slideId: slide.id`), so the
     draft of the slide before a change must reach the callback of the render that showed it, not
     the new slide's: a collaborator's delete or an agent's goto changes the slide with no blur */
  it("writes the old slide's draft through the old slide's callback on a slide change", () => {
    const writes: Array<[string, string]> = [];
    const pane = (slideId: string, notes: string) => (
      <NotesPane
        slideId={slideId}
        notes={notes}
        onCommit={(text) => writes.push([slideId, text])}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
      />
    );
    const { rerender } = render(pane('s1', 'One'));
    fireEvent.change(field(), { target: { value: 'One more' } });
    rerender(pane('s2', 'Two'));
    expect(writes).toEqual([['s1', 'One more']]);
    expect(field().value).toBe('Two');
    act(() => {
      vi.advanceTimersByTime(NOTES_BURST_MS * 2);
    });
    expect(writes).toEqual([['s1', 'One more']]);
    /* the new slide's typing goes to the new slide */
    fireEvent.change(field(), { target: { value: 'Two more' } });
    act(() => {
      vi.advanceTimersByTime(NOTES_BURST_MS + 10);
    });
    expect(writes).toEqual([
      ['s1', 'One more'],
      ['s2', 'Two more'],
    ]);
  });

  it('writes a held draft when the pane unmounts, and the timer writes nothing after', () => {
    const onCommit = vi.fn();
    const { unmount } = render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={onCommit}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
      />,
    );
    fireEvent.change(field(), { target: { value: 'Typed' } });
    unmount();
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith('Typed');
    act(() => {
      vi.advanceTimersByTime(NOTES_BURST_MS * 2);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(heldNotes()).toBe(0);
  });

  /* the page counts a held draft in its leave warning and writes it on pagehide and when the tab
     turns hidden (apps/studio/src/editor/leave-warning.ts), as it does InlineText's bursts */
  it('counts a draft its timer has not written, and flushHeldNotes writes it at once', () => {
    const onCommit = vi.fn();
    render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={onCommit}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
      />,
    );
    expect(heldNotes()).toBe(0);
    fireEvent.change(field(), { target: { value: 'Held' } });
    expect(heldNotes()).toBe(1);
    flushHeldNotes();
    expect(onCommit).toHaveBeenCalledWith('Held');
    expect(heldNotes()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(NOTES_BURST_MS * 2);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    /* a burst the timer writes leaves the count too */
    fireEvent.change(field(), { target: { value: 'Held again' } });
    expect(heldNotes()).toBe(1);
    act(() => {
      vi.advanceTimersByTime(NOTES_BURST_MS + 10);
    });
    expect(heldNotes()).toBe(0);
    expect(onCommit).toHaveBeenLastCalledWith('Held again');
  });

  it('clamps the height to 40 percent of the window and hides under 16 px', () => {
    expect(clampNotesHeight(100, 900)).toBe(100);
    expect(clampNotesHeight(500, 900)).toBe(360);
    expect(clampNotesHeight(10, 900)).toBe(0);
  });

  it('the handle drags, double clicks and takes the arrows; hidden it keeps the handle', () => {
    const onHeightChange = vi.fn();
    const { container, rerender } = render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={() => undefined}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={onHeightChange}
        windowHeight={900}
      />,
    );
    const handle = container.querySelector<HTMLButtonElement>('[data-control="notes.handle"]');
    if (!handle) throw new Error('no handle');
    expect(handle.getAttribute('data-tip')).toBe('Speaker notes');
    expect(handle.hasAttribute('title')).toBe(false);
    /* the page renders the editor on each height: one per animation frame, the last move wins */
    const frames: Array<FrameRequestCallback | null> = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    vi.stubGlobal('cancelAnimationFrame', (handle: number) => {
      frames[handle - 1] = null;
    });
    const flushFrame = () =>
      act(() => {
        for (const callback of frames.splice(0)) callback?.(0);
      });
    fireEvent.pointerDown(handle, { button: 0, clientY: 800 });
    fireEvent.pointerMove(window, { clientY: 760 });
    fireEvent.pointerMove(window, { clientY: 700 });
    expect(onHeightChange).not.toHaveBeenCalled();
    flushFrame();
    expect(onHeightChange).toHaveBeenCalledTimes(1);
    expect(onHeightChange).toHaveBeenLastCalledWith(NOTES_DEFAULT_HEIGHT + 100);
    /* the release sends its own height at once and drops the frame still pending */
    fireEvent.pointerMove(window, { clientY: 100 });
    fireEvent.pointerUp(window, { clientY: 100 });
    expect(onHeightChange).toHaveBeenCalledTimes(2);
    expect(onHeightChange).toHaveBeenLastCalledWith(360);
    flushFrame();
    expect(onHeightChange).toHaveBeenCalledTimes(2);
    /* a cancelled pointer (the system took it) ends the drag at the last height it showed */
    onHeightChange.mockClear();
    fireEvent.pointerDown(handle, { button: 0, clientY: 800 });
    fireEvent.pointerMove(window, { clientY: 780 });
    fireEvent.pointerCancel(window);
    expect(onHeightChange).toHaveBeenCalledTimes(1);
    expect(onHeightChange).toHaveBeenLastCalledWith(NOTES_DEFAULT_HEIGHT + 20);
    fireEvent.pointerMove(window, { clientY: 600 });
    flushFrame();
    expect(onHeightChange).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
    fireEvent.doubleClick(handle);
    expect(onHeightChange).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true });
    expect(onHeightChange).toHaveBeenLastCalledWith(NOTES_DEFAULT_HEIGHT + 40);
    rerender(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={() => undefined}
        height={0}
        onHeightChange={onHeightChange}
        windowHeight={900}
      />,
    );
    expect(container.querySelector('.ts-notes.is-hidden')).not.toBeNull();
    expect(container.querySelector('[data-control="notes.text"]')).toBeNull();
    expect(container.querySelector('[data-control="notes.handle"]')).not.toBeNull();
    fireEvent.keyDown(container.querySelector('[data-control="notes.handle"]')!, { key: 'Enter' });
    expect(onHeightChange).toHaveBeenLastCalledWith(NOTES_DEFAULT_HEIGHT);
  });

  it('the field carries the tooltip with the key, shown on a keyboard focus and gone at the first keystroke', () => {
    render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={() => undefined}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
      />,
    );
    const area = field();
    expect(area.getAttribute('data-tip')).toBe('Speaker notes');
    expect(area.hasAttribute('title')).toBe(false);
    fireEvent.focus(area);
    const plate = document.getElementById('pt-tip');
    if (!plate) throw new Error('no tooltip layer');
    expect(plate.hidden).toBe(false);
    expect(plate.querySelector('.pt-tip-name')?.textContent).toBe('Speaker notes');
    /* the registry's chord for this keyboard (docs/REBUILD.md R6): jsdom reads as Windows here */
    expect(plate.querySelector('.pt-tip-key')?.textContent).toMatch(
      /^(Cmd Option|Ctrl Alt) Shift S$/,
    );
    expect(area.getAttribute('aria-description')).toBe(
      'Notes for the presenter, shown in presenter view and never on the slide.',
    );
    fireEvent.keyDown(area, { key: 'O' });
    expect(plate.hidden).toBe(true);
    expect(area.hasAttribute('aria-describedby')).toBe(false);
    /* the keystroke still reaches the field's own keys: Escape writes and leaves */
    const onCommit = vi.fn();
    cleanup();
    render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={onCommit}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
      />,
    );
    fireEvent.change(field(), { target: { value: 'One' } });
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(onCommit).toHaveBeenCalledWith('One');
  });

  it('Cmd Option Shift S focuses the field from anywhere and opens a hidden pane', () => {
    const onHeightChange = vi.fn();
    render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={() => undefined}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={onHeightChange}
        windowHeight={900}
      />,
    );
    fireEvent.keyDown(window, { key: 's', metaKey: true, altKey: true, shiftKey: true });
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(document.activeElement).toBe(field());
    cleanup();
    render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={() => undefined}
        height={0}
        onHeightChange={onHeightChange}
        windowHeight={900}
      />,
    );
    fireEvent.keyDown(window, { key: 'S', metaKey: true, altKey: true, shiftKey: true });
    expect(onHeightChange).toHaveBeenLastCalledWith(NOTES_DEFAULT_HEIGHT);
  });

  it('draws no prompt for a reader, who cannot add notes', () => {
    render(
      <NotesPane
        slideId="s1"
        notes=""
        onCommit={() => undefined}
        height={NOTES_DEFAULT_HEIGHT}
        onHeightChange={() => undefined}
        windowHeight={900}
        readOnly
      />,
    );
    expect(field().placeholder).toBe('');
    expect(field().readOnly).toBe(true);
  });
});
