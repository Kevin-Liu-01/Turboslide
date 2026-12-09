// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderSlide } from '@turboslide/render/slide';
import type { DeckDocument } from '@turboslide/schema/deck';
import { runChanges } from '@turboslide/schema/diff';
import { freeformDocument } from '@turboslide/schema/fixtures';
import type { EditorOverlayView } from '@turboslide/viewer/Editor';
import type { Box, MeasuredBoxes } from '@turboslide/viewer/Gestures';

import type { VersionDiffView } from '../editor-shell';
import { ShowChanges } from '../ShowChanges';

// Show changes underlines the runs whose words changed (gslides-parity SPEC-3 0.44, 5.7). Until
// version.diff answered `runs`, the overlay read text ops from the answer's mutations, which are
// diffDecks' and carry none, so a picked version drew the block plate and never the underline
// (the side session of 2026-12-08; versions-by-author.spec.ts line 195). Here the answer's runs
// come from runChanges over two documents, and the boxes are keyed by the `data-run` and
// `data-block` attributes the renderer writes on the slide as it now stands, the way the editor
// measures them: a canvas text block and a title slide's heading, which a text op names at
// /heading and the sheet tags heading/text.

afterEach(cleanup);

const K = 0.5;

/** One distinct box per tagged element of the rendered slide, as the editor's measure keys them. */
function boxesOf(document: DeckDocument, slideId: string): MeasuredBoxes {
  const slide = document.slides[slideId];
  if (slide === undefined) throw new Error(`fixture: no slide ${slideId}`);
  const host = window.document.createElement('div');
  host.innerHTML = renderSlide(document.deck, slide, {
    theme: 'light',
    chrome: false,
    assetBase: '',
    blockAttrs: true,
    gtWord: true,
  }).html;
  const boxes: MeasuredBoxes = { blocks: {}, slots: {}, runs: {}, parts: {} };
  let n = 0;
  const next = (): Box => {
    n += 1;
    return [100 * n, 50 * n, 400, 40];
  };
  host.querySelectorAll<HTMLElement>('[data-block]').forEach((el) => {
    boxes.blocks[el.dataset.block ?? ''] = next();
  });
  host.querySelectorAll<HTMLElement>('[data-run]').forEach((el) => {
    boxes.runs[el.dataset.run ?? ''] = next();
  });
  return boxes;
}

function viewOf(slideId: string, boxes: MeasuredBoxes): EditorOverlayView {
  return { slideId, k: K, boxes } as unknown as EditorOverlayView;
}

/** A picked version that typed into the title's heading and into the canvas's box. */
function picked(): { before: DeckDocument; after: DeckDocument; diff: VersionDiffView } {
  const before = freeformDocument();
  const after = freeformDocument();
  const title = after.slides.title;
  if (title?.kind !== 'title') throw new Error('fixture');
  title.heading = 'General Translation beta';
  const free = after.slides.free;
  const box = free?.kind === 'content' ? free.slots.main?.find((b) => b.id === 'box') : undefined;
  if (box?.type !== 'box') throw new Error('fixture');
  box.text = 'A plate box with a hairline. Typed.';
  const diff: VersionDiffView = {
    from: 1,
    to: 2,
    byAuthor: [
      {
        author: { kind: 'human', name: 'Maya', principalId: 'anon_maya' },
        blocks: [
          { slideId: 'title', blockId: 'heading', ops: ['text.splice'] },
          { slideId: 'free', blockId: 'box', ops: ['text.splice'] },
        ],
      },
    ],
    runs: runChanges(before, after),
  };
  return { before, after, diff };
}

function underlines(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-control="versions.changeRun"]')];
}

describe('Show changes draws the run underline', () => {
  it('on a title slide heading, at the heading/text run the sheet tags', () => {
    const { after, diff } = picked();
    const boxes = boxesOf(after, 'title');
    expect(Object.keys(boxes.runs)).toContain('heading/text');
    render(<ShowChanges view={viewOf('title', boxes)} diff={diff} />);
    expect(document.querySelectorAll('[data-control="versions.change"]')).toHaveLength(1);
    const lines = underlines();
    expect(lines).toHaveLength(1);
    const line = lines[0]!;
    expect(line.dataset.kind).toBe('insert');
    expect(line.classList.contains('ts-change-run')).toBe(true);
    expect(line.classList.contains('is-insert')).toBe(true);
    const [x, y, w, h] = boxes.runs['heading/text']!;
    expect(line.style.left).toBe(`${x * K}px`);
    expect(line.style.top).toBe(`${y * K}px`);
    expect(line.style.width).toBe(`${w * K}px`);
    expect(line.style.height).toBe(`${h * K}px`);
  });

  it('on a canvas text block, and on no run the version left alone', () => {
    const { after, diff } = picked();
    const boxes = boxesOf(after, 'free');
    expect(Object.keys(boxes.runs)).toEqual(
      expect.arrayContaining(['box/text', 'p1/text', 'h/text']),
    );
    render(<ShowChanges view={viewOf('free', boxes)} diff={diff} />);
    const lines = underlines();
    expect(lines).toHaveLength(1);
    const [x, y] = boxes.runs['box/text']!;
    expect(lines[0]!.style.left).toBe(`${x * K}px`);
    expect(lines[0]!.style.top).toBe(`${y * K}px`);
  });

  it('strikes a run that lost words', () => {
    const { after, diff } = picked();
    const struck: VersionDiffView = {
      ...diff,
      runs: [{ slideId: 'title', blockId: 'heading', path: '/text', kind: 'delete' }],
    };
    render(<ShowChanges view={viewOf('title', boxesOf(after, 'title'))} diff={struck} />);
    const lines = underlines();
    expect(lines).toHaveLength(1);
    expect(lines[0]!.classList.contains('is-delete')).toBe(true);
  });
});
