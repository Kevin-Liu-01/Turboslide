// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { EditSearch } from '../page-parts/edit-search';

// The /try page's link guard is registered once (TryPage.tsx): the mount effect adds it with the
// session and removes it with the session, so a render with a new search adds no second listener
// and an unmount leaves none behind (frame.ts `tryLinkGuard`).

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

/* the editor and the session are stand-ins: this test reads the guard alone */
vi.mock('../editor/EditorRoot', () => ({ EditorRoot: () => null }));

vi.mock('./session', () => ({
  trySession: () => ({
    start: () => () => undefined,
    runner: { pause: () => undefined, resume: () => undefined, state: () => null },
    room: { entries: async () => [], versions: () => [] },
    visitor: { author: { kind: 'human', name: 'Cobalt 118', principalId: 'anon_test' } },
    press: () => undefined,
    guests: { active: () => [] },
    payload: {},
    attachVisitor: () => undefined,
  }),
}));

const { TryPage } = await import('./TryPage');

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

/** Whether a listener call is the guard's: a click listener in the capture phase. */
function isGuard(call: unknown[]): boolean {
  const options = call[2] as { capture?: boolean } | undefined;
  return call[0] === 'click' && options?.capture === true;
}

describe('TryPage', () => {
  it('adds the link guard once and removes it on unmount', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const render = (search: EditSearch) =>
      act(() => {
        root.render(createElement(TryPage, { search, still: true, onSearch: () => undefined }));
      });
    render({});
    render({ mode: 'grid' });
    render({});
    const added = add.mock.calls.filter(isGuard);
    expect(added).toHaveLength(1);
    act(() => root.unmount());
    /* useMountEffect defers its cleanup by one timer tick, so a remount in the same tick keeps it */
    act(() => vi.runOnlyPendingTimers());
    const removed = remove.mock.calls.filter(isGuard);
    expect(removed).toHaveLength(1);
    expect(removed[0]?.[1]).toBe(added[0]?.[1]);
  });
});
