// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Version } from '@turboslide/schema/mutations';

import type { VersionDiffView } from '../editor-shell';
import { useVersionDiff } from '../useVersionDiff';

// Show changes draws the diff of the version picked now (SPEC-3 5.7; core matrix row
// versions.show-changes-marks). The deploy guard's preview walk of 721e93713 drew 0 marks on the
// newest version: turning Show changes on asked again for a version picked earlier, that answer
// landed after the newest pick's, and the shell drew whichever answer landed last.

afterEach(cleanup);

const version = (n: number): Version => ({
  n,
  revision: n * 10,
  author: { kind: 'human', name: `Person ${n}`, principalId: `p${n}` },
  note: '',
  createdAt: new Date(Date.UTC(2026, 11, 9, 0, n)).toISOString(),
  mutations: [],
});

const viewOf = (picked: Version): VersionDiffView => ({
  from: picked.revision - 10,
  to: picked.revision,
  byAuthor: [],
});

/** One diff request, answered when the test says. */
type Asked = {
  version: Version;
  resolve: (diff: VersionDiffView) => void;
  reject: (error: unknown) => void;
};

type Props = { showChanges: boolean; picked: Version | null };

function mount() {
  const asked: Asked[] = [];
  const ask = vi.fn(
    (picked: Version) =>
      new Promise<VersionDiffView>((resolve, reject) => {
        asked.push({ version: picked, resolve, reject });
      }),
  );
  const onError = vi.fn();
  const hook = renderHook<VersionDiffView | null, Props>(
    ({ showChanges, picked }) => useVersionDiff(showChanges, picked, ask, onError),
    { initialProps: { showChanges: false, picked: null } },
  );
  return { asked, ask, onError, ...hook };
}

/** Settles one request and lets its callbacks and the render run. */
async function settle(run: () => void): Promise<void> {
  await act(async () => {
    run();
    await Promise.resolve();
  });
}

describe('useVersionDiff', () => {
  const named = version(1);
  const newest = version(2);

  it('keeps the newest pick when an earlier pick asked again by Show changes answers last', async () => {
    const { asked, ask, result, rerender } = mount();
    /* the walk's versions.pick leaves the named version picked with Show changes off */
    rerender({ showChanges: false, picked: named });
    expect(ask).not.toHaveBeenCalled();
    /* turning Show changes on asks again for it, and the walk then picks the newest version */
    rerender({ showChanges: true, picked: named });
    rerender({ showChanges: true, picked: newest });
    expect(asked.map((request) => request.version.n)).toEqual([1, 2]);

    await settle(() => asked[1]?.resolve(viewOf(newest)));
    expect(result.current).toEqual(viewOf(newest));
    await settle(() => asked[0]?.resolve(viewOf(named)));
    expect(result.current).toEqual(viewOf(newest));
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('shows no marks for a new pick until its own answer lands', async () => {
    const { asked, result, rerender } = mount();
    rerender({ showChanges: true, picked: named });
    await settle(() => asked[0]?.resolve(viewOf(named)));
    expect(result.current).toEqual(viewOf(named));

    rerender({ showChanges: true, picked: newest });
    expect(result.current).toBeNull();
    await settle(() => asked[1]?.resolve(viewOf(newest)));
    expect(result.current).toEqual(viewOf(newest));
  });

  it('drops the answer in flight when the pick is cleared or Show changes turns off', async () => {
    const { asked, result, rerender } = mount();
    rerender({ showChanges: true, picked: newest });
    rerender({ showChanges: true, picked: null });
    await settle(() => asked[0]?.resolve(viewOf(newest)));
    expect(result.current).toBeNull();

    rerender({ showChanges: true, picked: newest });
    rerender({ showChanges: false, picked: newest });
    await settle(() => asked[1]?.resolve(viewOf(newest)));
    expect(result.current).toBeNull();

    /* on again over the same pick asks again */
    rerender({ showChanges: true, picked: newest });
    expect(asked).toHaveLength(3);
    await settle(() => asked[2]?.resolve(viewOf(newest)));
    expect(result.current).toEqual(viewOf(newest));
  });

  it('says the refusal of the newest request only', async () => {
    const { asked, onError, result, rerender } = mount();
    rerender({ showChanges: true, picked: named });
    rerender({ showChanges: true, picked: newest });

    await settle(() => asked[0]?.reject(new Error('outdated')));
    expect(onError).not.toHaveBeenCalled();
    const refusal = new Error('revision 20 is past the head');
    await settle(() => asked[1]?.reject(refusal));
    expect(onError).toHaveBeenCalledExactlyOnceWith(refusal);
    expect(result.current).toBeNull();
  });
});
