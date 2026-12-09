// The versions the Show changes row picks (`versions.show-changes-marks`). Show changes draws the
// selected version's own edits against the record before it (SPEC-3 5.7; research-3 08 6.2), and
// `version.save` writes a named version as a record with no edits at the revision it names. The
// row picked the named version before its edits until 2026-12-08 and read 0 marks on all three
// guard passes of that day ("picked versionHistory.157.pick (named row versionHistory.157.pick);
// marks with Show changes on 0"); these cases pin the pick to the versions that made the edits.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { changeVersions, diffBlocks, pickPlan, recordBefore, runBlock } from './areas/share.mjs';

/** A record as `version.list` answers it; only the fields the pick reads. */
const record = (n, revision, mutations, note = '') => ({ n, revision, note, mutations });

/* the log of the row's reading on a dev server (2026-12-08, tmp store): the title typed, the
   version named, the heading edited, the box placed (a canvas conversion and the insert in one
   write) */
const LOG = [
  record(1, 1, [{ op: 'text.splice', slideId: 'title', blockId: 'heading', path: '/heading' }]),
  record(2, 1, [], 'Before the customer copy'),
  record(3, 2, [{ op: 'text.splice', slideId: 'title', blockId: 'heading', path: '/heading' }]),
  record(4, 3, [
    { op: 'slide.replace', slideId: 'title' },
    { op: 'block.insert', slideId: 'title', slot: 'main', block: { id: 'changed-box' } },
  ]),
];

describe('changeVersions', () => {
  it('picks the box insert and the newest heading edit, never the named record', () => {
    const picks = changeVersions(LOG, { boxId: 'changed-box', headBlock: 'heading' });
    expect(picks.box?.n).toBe(4);
    expect(picks.heading?.n).toBe(3);
    expect([picks.box?.note, picks.heading?.note]).toEqual(['', '']);
  });

  it('answers null for an edit the log does not hold', () => {
    const picks = changeVersions(LOG.slice(0, 3), { boxId: 'changed-box', headBlock: 'heading' });
    expect(picks.box).toBeNull();
    expect(picks.heading?.n).toBe(3);
  });

  it('never picks a named record, even one that names a version carrying the edits', () => {
    const named = [...LOG, record(5, 3, [], 'After the customer copy')];
    const picks = changeVersions(named, { boxId: 'changed-box', headBlock: 'heading' });
    expect(picks.box?.n).toBe(4);
    expect(picks.heading?.n).toBe(3);
  });

  it("reads a canvas heading block's splice and an older client's field write", () => {
    const block = [record(7, 9, [{ op: 'text.splice', blockId: 'h1', path: '/text' }])];
    expect(changeVersions(block, { boxId: 'b', headBlock: 'h1' }).heading?.n).toBe(7);
    const field = [record(8, 10, [{ op: 'slide.set', slideId: 'title', path: '/heading' }])];
    expect(changeVersions(field, { boxId: 'b', headBlock: 'heading' }).heading?.n).toBe(8);
  });

  it('does not take a move of the heading block for a text edit', () => {
    const moved = [record(9, 11, [{ op: 'block.set', blockId: 'heading', path: '/pos' }])];
    expect(changeVersions(moved, { boxId: 'b', headBlock: 'heading' }).heading).toBeNull();
  });
});

describe('pickPlan', () => {
  const ids = { boxId: 'changed-box', headBlock: 'heading' };

  it('picks each version once, in panel order, with the blocks it must mark', () => {
    const plan = pickPlan(changeVersions(LOG, ids), ids);
    expect(plan.map((row) => [row.version.n, row.blocks])).toEqual([
      [4, ['changed-box']],
      [3, ['heading']],
    ]);
  });

  it('picks once when the checkpoint wrote both edits in one record', () => {
    /* the share walk on the dev server (2026-12-08): both edits landed in record 15, and a
       second click on that row cleared the pick and read 0 marks */
    const merged = [
      record(12, 11, [], 'Before the customer copy'),
      record(15, 14, [
        { op: 'text.splice', slideId: 'title', blockId: 'heading', path: '/heading' },
        { op: 'slide.replace', slideId: 'title' },
        { op: 'block.insert', slideId: 'title', slot: 'main', block: { id: 'changed-box' } },
      ]),
    ];
    const plan = pickPlan(changeVersions(merged, ids), ids);
    expect(plan.map((row) => [row.version.n, row.blocks])).toEqual([
      [15, ['changed-box', 'heading']],
    ]);
  });

  it('leaves out an edit no version carries', () => {
    expect(pickPlan({ box: null, heading: LOG[2] }, ids)).toEqual([
      { version: LOG[2], blocks: ['heading'] },
    ]);
  });
});

describe('recordBefore', () => {
  it('answers the record before a version in the log, the `from` of its diff', () => {
    expect(recordBefore(LOG, LOG[3])?.n).toBe(3);
    expect(recordBefore(LOG, LOG[2])?.n).toBe(2);
  });

  it('answers null for the first record and for a version the log does not hold', () => {
    expect(recordBefore(LOG, LOG[0])).toBeNull();
    expect(recordBefore(LOG, record(99, 50, []))).toBeNull();
  });
});

describe('diffBlocks', () => {
  it('names each block a diff touched, or its slide when the change names no block', () => {
    const view = {
      from: 2,
      to: 3,
      byAuthor: [
        {
          author: { kind: 'human', name: 'Ada' },
          blocks: [{ slideId: 'title', blockId: 'changed-box', ops: ['block.insert'] }],
        },
        {
          author: { kind: 'agent', name: 'run' },
          blocks: [{ slideId: 'title', ops: ['slide.set'] }],
        },
      ],
    };
    expect(diffBlocks(view)).toEqual(['changed-box', 'title']);
  });

  it('answers an empty list for an empty diff', () => {
    expect(diffBlocks({ from: 3, to: 3, byAuthor: [] })).toEqual([]);
    expect(diffBlocks(undefined)).toEqual([]);
  });
});

describe('runBlock', () => {
  it('reads the block before the first slash of a run key', () => {
    expect(runBlock('heading/text')).toBe('heading');
    expect(runBlock('list/items/0/key')).toBe('list');
    expect(runBlock('heading')).toBe('heading');
  });
});

describe('the versions.show-changes-marks step', () => {
  const source = readFileSync(new URL('./areas/share.mjs', import.meta.url), 'utf8');
  const at = source.indexOf("'versions.show-changes-marks',\n", source.indexOf('await t.step('));
  const body = source.slice(at, source.indexOf('await t.step(', at));

  it('picks by changeVersions and pickPlan, and no longer by the named row', () => {
    expect(at).toBeGreaterThan(0);
    expect(body).toContain('changeVersions(log, { boxId: box.id, headBlock })');
    expect(body).toContain('pickPlan(picks, { boxId: box.id, headBlock })');
    expect(body).not.toContain('Before the customer copy');
  });

  it("says on a missed pick whether the row took it, the snackbar's sentence and the served diff", () => {
    /* the guard's preview walk of 721e93713 read 0 marks on the box's version with nothing to
       tell a refused or slow diff from a click that did not land */
    expect(body).toContain('recordBefore(log, version)');
    expect(body).toContain(".invoke('version.diff', { from, to })");
    expect(body).toContain('[data-control="snackbar"]');
    expect(body).toContain('picked: await isPicked(control)');
  });
});
