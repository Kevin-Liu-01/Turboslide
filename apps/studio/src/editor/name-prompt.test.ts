import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TAB_ONLY } from '@turboslide/chrome/menus/strings';
import type { Mutation } from '@turboslide/schema/mutations';

import { heroDocument } from '../try/hero-deck';
import { createTabBackend } from '../try/tab-backend';
import type { TabPerson } from '../try/tab-backend';
import type { EditorDeck } from '../server/write';
import { createEditorController } from './controller';
import type { EditorController } from './controller';

// The name prompt fires on the first edit, never on open (SPEC-3 0.18). /new reads the caller's
// identity after the mount (page-parts/new-page.tsx), so a visitor who types before it lands has
// made that edit already: the prompt opens when the identity lands, or at the end of the inline
// session that is still open then. Measured on production at 24c3052e3: the title was typed
// 0.6 s after the load, the identity landed 0.5 s later, and with no prompt at the first edit it
// opened on an edit twenty seconds later. The controller runs over the tab backend with its
// tab-only switch removed, because a presentation in the tab alone asks for no name.

const visitor: TabPerson = {
  author: {
    kind: 'human',
    name: 'Cobalt 118',
    principalId: 'anon_0f1e2d3c-4b5a-4978-8a9b-0c1d2e3f4a5b',
  },
  role: 'owner',
  trust: 'label',
  hue: 1,
};

const DECK = 'name-prompt';

const retitle = (value: string): Mutation => ({
  op: 'block.set',
  slideId: 'agenda',
  blockId: 'h',
  path: '/text',
  value,
});

describe('the name prompt', () => {
  let controller: EditorController;
  let stopRoom: () => void;
  let identity: NonNullable<EditorDeck['identity']>;

  const open = (withIdentity: boolean): void => {
    const { backend, room, payloadFor } = createTabBackend({
      deckId: DECK,
      document: heroDocument(DECK),
      people: [visitor],
      tabOnly: {
        sentence: TAB_ONLY.sentence,
        dialogs: ['share'],
        action: { label: 'New Presentation', run: () => undefined },
      },
      openPage: () => undefined,
      checkpointIdleMs: 50,
    });
    stopRoom = () => room.stop();
    const payload = payloadFor(visitor);
    identity = payload.identity!;
    controller = createEditorController({
      deckId: DECK,
      author: visitor.author,
      payload: withIdentity ? payload : { ...payload, identity: undefined },
      backend: { ...backend, tabOnly: undefined },
    });
    controller.attachEditorShell({ say: () => undefined });
    controller.start();
  };
  const prompted = (): boolean => controller.getSnapshot().namePrompt;

  beforeEach(() => {
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        throw new Error('a request left the tab');
      }),
    );
  });

  afterEach(() => {
    controller.stop();
    stopRoom();
    vi.unstubAllGlobals();
  });

  it('opens on the first edit when the identity is there', async () => {
    open(true);
    expect(identity.trust).toBe('label');
    expect(prompted()).toBe(false);
    await controller.commit([retitle('Agenda today')], 'block.set');
    expect(prompted()).toBe(true);
  });

  it('opens when the identity lands after the first edit', async () => {
    open(false);
    await controller.commit([retitle('Agenda today')], 'block.set');
    expect(prompted()).toBe(false);
    controller.adoptIdentity(identity);
    expect(prompted()).toBe(true);
  });

  it('waits for the inline session when the identity lands mid word', async () => {
    open(false);
    controller.noteInlineSession(true);
    await controller.commit([retitle('Agenda t')], 'block.set');
    controller.adoptIdentity(identity);
    expect(prompted()).toBe(false);
    controller.noteInlineSession(false);
    expect(prompted()).toBe(true);
  });

  it('stays closed when the identity lands before any edit', () => {
    open(false);
    controller.adoptIdentity(identity);
    expect(prompted()).toBe(false);
  });
});
