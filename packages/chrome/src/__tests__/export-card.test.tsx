// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  EXPORT_CARD_HOLD_MS,
  ExportCard,
  clearExportJob,
  currentExportJob,
  exportCardLine,
  showExportJob,
  updateExportJob,
} from '../ExportCard';

afterEach(() => {
  act(() => clearExportJob());
  cleanup();
  vi.useRealTimers();
});

const card = (root: HTMLElement) => root.querySelector('[data-control="export.card"]');

describe('the export card (docs/REBUILD.md R9)', () => {
  it('names the file and reads the progress, never a percentage, while the file is made', () => {
    const view = render(<ExportCard />);
    act(() => showExportJob({ name: 'Deck.pptx', state: 'running', line: 'Preparing', pages: 12 }));
    act(() => updateExportJob({ line: 'Preparing your PowerPoint file, slide 3 of 12' }));
    const text = card(view.container)?.textContent ?? '';
    expect(text).toContain('Deck.pptx');
    expect(text).toContain('slide 3 of 12');
    expect(text).not.toContain('%');
    expect(card(view.container)?.getAttribute('role')).toBe('status');
    /* a running job has no X: it leaves when the file is saved or refused */
    expect(view.container.querySelector('[data-control="export.card.dismiss"]')).toBeNull();
  });

  it('reads the page count once saved and leaves after the hold unless the pointer rests on it', () => {
    vi.useFakeTimers();
    const view = render(<ExportCard />);
    act(() => showExportJob({ name: 'Deck.pdf', state: 'saved', line: '', pages: 6 }));
    expect(card(view.container)?.textContent).toContain('Saved, 6 pages');
    fireEvent.pointerEnter(card(view.container) as HTMLElement);
    act(() => vi.advanceTimersByTime(EXPORT_CARD_HOLD_MS + 1));
    expect(currentExportJob()).not.toBeNull();
    fireEvent.pointerLeave(card(view.container) as HTMLElement);
    act(() => vi.advanceTimersByTime(EXPORT_CARD_HOLD_MS + 1));
    expect(currentExportJob()).toBeNull();
  });

  it('keeps a refusal until it is dismissed, as an error notice', () => {
    vi.useFakeTimers();
    const view = render(<ExportCard />);
    act(() =>
      showExportJob({
        name: 'Deck.pptx',
        state: 'failed',
        line: 'The PowerPoint file could not be made. Try again in a minute',
        pages: 12,
      }),
    );
    act(() => vi.advanceTimersByTime(EXPORT_CARD_HOLD_MS * 6));
    expect(card(view.container)?.textContent).toContain('could not be made');
    fireEvent.click(
      view.container.querySelector('[data-control="export.card.dismiss"]') as Element,
    );
    expect(currentExportJob()).toBeNull();
  });

  it('says one page in the singular', () => {
    expect(exportCardLine({ name: 'a.pdf', state: 'saved', line: '', pages: 1 })).toBe(
      'Saved, 1 page',
    );
  });
});
