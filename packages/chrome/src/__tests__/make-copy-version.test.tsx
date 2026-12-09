// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { workedDocument } from '@turboslide/schema/fixtures';
import type { Version } from '@turboslide/schema/mutations';

import { MakeCopyDialog } from '../dialogs/MakeCopy';
import { buildMenuContext, DEFAULT_SETTINGS } from '../editor-shell';
import type { EditorShellInput } from '../editor-shell';
import { EditorShellContext } from '../editor-shell-context';
import type { EditorShellState } from '../editor-shell-context';
import { hideTooltip } from '../Tooltip';
import { formatWhen } from '../VersionsPanel';

// Make a copy at a version (gslides-parity SPEC-3 5.7): Version history > a version's More > Make
// a copy opens the dialog over that version, whose lead names the version as the panel does and
// whose Make a copy sends `deck.copy { atRevision }` with the version's revision; File > Make a
// copy opens it without one and sends no revision, as before.

const doc = workedDocument();
const REVISION = 412;

function version(note: string): Version {
  return {
    n: 7,
    revision: 405,
    author: { kind: 'human', name: 'Ada Lovelace', principalId: 'usr_ada' },
    note,
    createdAt: '2026-12-01T18:45:00.000Z',
    mutations: [],
  };
}

function mount(picked?: Version) {
  const dispatch = vi.fn(() => Promise.resolve({ deckId: 'copy-of-the-deck', revision: 0 }));
  const input = {
    deckId: 'the-deck',
    document: doc,
    slideId: doc.deck.sections[0]?.slideIds[0] ?? '',
    revision: REVISION,
    dispatch,
  } as unknown as EditorShellInput;
  const state = {
    input,
    platform: 'mac',
    menuContext: buildMenuContext(input, DEFAULT_SETTINGS, 'mac'),
    settings: DEFAULT_SETTINGS,
    closeDialog: vi.fn(),
    say: vi.fn(),
  } as unknown as EditorShellState;
  const { container } = render(
    <EditorShellContext.Provider value={state}>
      <MakeCopyDialog {...(picked === undefined ? {} : { version: picked })} />
    </EditorShellContext.Provider>,
  );
  const find = (control: string) =>
    container.ownerDocument.querySelector<HTMLElement>(`[data-control="${control}"]`);
  return { dispatch, find };
}

/** The dialog's text, which carries the lead when there is one. */
function dialogText(find: (control: string) => HTMLElement | null): string {
  return find('dialog.makeCopy')?.textContent ?? '';
}

async function makeCopy(find: (control: string) => HTMLElement | null) {
  const ok = find('dialog.makeCopy.ok');
  if (ok === null) throw new Error('no Make a copy button');
  await act(async () => {
    fireEvent.click(ok);
    await Promise.resolve();
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  hideTooltip();
  cleanup();
});

describe('Make a copy over a version of Version history', () => {
  it("names the version by its note and sends the version's revision", async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { dispatch, find } = mount(version('Before the beta'));
    expect(dialogText(find)).toContain(`Before the beta, ${formatWhen(version('').createdAt)}`);
    await makeCopy(find);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith('deck.copy', {
      id: 'the-deck',
      name: `Copy of ${doc.deck.title}`,
      atRevision: 405,
      baseRevision: REVISION,
    });
  });

  it('names an unnamed version by its time, as the panel words it', () => {
    const { find } = mount(version(''));
    expect(dialogText(find)).toContain(`The version of ${formatWhen(version('').createdAt)}`);
  });
});

describe('File > Make a copy', () => {
  it('names no version and sends no revision: the copy is the current document', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { dispatch, find } = mount();
    expect(dialogText(find)).not.toContain('The version of');
    await makeCopy(find);
    expect(dispatch).toHaveBeenCalledWith('deck.copy', {
      id: 'the-deck',
      name: `Copy of ${doc.deck.title}`,
      baseRevision: REVISION,
    });
  });
});
