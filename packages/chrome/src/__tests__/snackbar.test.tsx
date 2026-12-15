// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOTICE_HOLD_MS, notify, resetNoticesForTests } from '../notice';
import { Snackbar, useSnackbar } from '../Snackbar';
import { hideTooltip } from '../Tooltip';

// The notice region (docs/REBUILD.md G7; SPEC 1.1, 11.3): one line, at most one action, an X;
// held 4 s, an error until it is dismissed; a new notice replaces the one on screen; the action
// runs and dismisses; Esc dismisses while the action or the X has focus and does nothing
// elsewhere; the plate is a status live region that stays mounted, and a page draws one region
// however many surfaces mount one.

type Show = (text: string, action?: { label: string; run: () => void }) => void;

function Harness({
  onShow,
  regions = 1,
}: {
  onShow: (show: Show, fail: Show) => void;
  regions?: number;
}) {
  const snack = useSnackbar();
  onShow(snack.show, snack.fail);
  return (
    <>
      <button type="button" id="elsewhere">
        Elsewhere
      </button>
      {Array.from({ length: regions }, (_, i) => (
        <Snackbar key={i} />
      ))}
    </>
  );
}

let show: Show = () => undefined;
let fail: Show = () => undefined;

function mount(regions = 1) {
  render(
    <Harness
      regions={regions}
      onShow={(s, f) => {
        show = s;
        fail = f;
      }}
    />,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  resetNoticesForTests();
});

afterEach(() => {
  hideTooltip();
  cleanup();
  vi.useRealTimers();
});

describe('the notice region', () => {
  it('stays mounted as a status region and shows a notice for four seconds', () => {
    mount();
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.classList.contains('is-on')).toBe(false);
    expect(region.textContent).toBe('');
    act(() => show('Slide deleted', { label: 'Undo', run: () => undefined }));
    expect(region.classList.contains('is-on')).toBe(true);
    expect(region.textContent).toContain('Slide deleted');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dismiss' }).getAttribute('data-tip')).toBe(
      'Dismiss',
    );
    act(() => {
      vi.advanceTimersByTime(NOTICE_HOLD_MS - 1);
    });
    expect(region.classList.contains('is-on')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(region.classList.contains('is-on')).toBe(false);
    expect(NOTICE_HOLD_MS).toBe(4000);
  });

  it('keeps an error until it is dismissed', () => {
    mount();
    act(() => fail('Could not save: the server refused the write'));
    const region = screen.getByRole('status');
    expect(region.getAttribute('data-tone')).toBe('error');
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(region.classList.contains('is-on')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(region.classList.contains('is-on')).toBe(false);
  });

  it('waits while the pointer rests on it and starts the hold again when it leaves', () => {
    mount();
    act(() => show('Moved to trash', { label: 'Undo', run: () => undefined }));
    const region = screen.getByRole('status');
    fireEvent.pointerEnter(region);
    act(() => {
      vi.advanceTimersByTime(NOTICE_HOLD_MS * 2);
    });
    expect(region.classList.contains('is-on')).toBe(true);
    fireEvent.pointerLeave(region);
    act(() => {
      vi.advanceTimersByTime(NOTICE_HOLD_MS);
    });
    expect(region.classList.contains('is-on')).toBe(false);
  });

  it('runs the one action and dismisses; the X dismisses', () => {
    mount();
    const run = vi.fn();
    act(() => show('Moved to trash', { label: 'Undo', run }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').classList.contains('is-on')).toBe(false);
    act(() => show('Link copied'));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByRole('status').classList.contains('is-on')).toBe(false);
  });

  it('dismisses on Esc while its action has focus, not from elsewhere', () => {
    mount();
    act(() => show('Row added', { label: 'Undo', run: () => undefined }));
    const elsewhere = document.getElementById('elsewhere') as HTMLElement;
    elsewhere.focus();
    fireEvent.keyDown(elsewhere, { key: 'Escape' });
    expect(screen.getByRole('status').classList.contains('is-on')).toBe(true);
    const undo = screen.getByRole('button', { name: 'Undo' });
    undo.focus();
    fireEvent.keyDown(undo, { key: 'Escape' });
    expect(screen.getByRole('status').classList.contains('is-on')).toBe(false);
  });

  it('replaces the notice on screen and restarts the hold', () => {
    mount();
    act(() => show('Slide deleted'));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    act(() => show('Deleted 3 slides'));
    const region = screen.getByRole('status');
    expect(region.textContent).toContain('Deleted 3 slides');
    expect(region.textContent).not.toContain('Slide deleted');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(region.classList.contains('is-on')).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(region.classList.contains('is-on')).toBe(false);
  });

  it('draws one region when several surfaces mount one, and takes notices from any module', () => {
    mount(3);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    act(() => void notify('Slide 2, press Enter', { hold: 1400 }));
    expect(screen.getByRole('status').textContent).toContain('Slide 2, press Enter');
    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(screen.getByRole('status').classList.contains('is-on')).toBe(false);
  });
});
