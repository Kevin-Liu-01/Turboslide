import { describe, expect, it } from 'vitest';

import type { DeckDocument } from '@turboslide/schema/deck';

import { DRAFT_ID_PATTERN } from '../server/deck-id';
import type { DraftBase } from '../server/write';
import { draftPayload } from './new-draft';

// The draft of /new as the browser builds it from the part every visitor shares
// (docs/rebuild/lane-1.md, "The fresh presentation from the cache"): the fields the server's
// draft carried when the document streamed it, with the id and the stamps made here.

const document = {
  deck: {
    id: 'blank',
    title: 'Untitled presentation',
    revision: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  slides: [{ id: 'title', kind: 'title' }],
} as unknown as DeckDocument;

const base = {
  document,
  sprite: '<svg></svg>',
  hosting: { store: 'file' },
  defaultKit: { templateId: 'blank' },
  room: { seq: 0, tier: 'memory' },
  auth: { signIn: false, email: false, github: false, google: false, mail: 'off' },
} as unknown as DraftBase;

describe('draftPayload', () => {
  it('names the draft with a fresh draft id and stamps it with the moment', () => {
    const now = new Date('2026-12-16T10:00:00.000Z');
    const payload = draftPayload(base, now);
    expect(payload.deckId).toMatch(DRAFT_ID_PATTERN);
    expect(payload.deckId.startsWith('untitled-20261216-')).toBe(true);
    expect(payload.document.deck.id).toBe(payload.deckId);
    expect(payload.document.deck.createdAt).toBe(now.toISOString());
    expect(payload.document.deck.updatedAt).toBe(now.toISOString());
    expect(payload.document.deck.revision).toBe(0);
    expect(payload.document.slides).toBe(document.slides);
  });

  it('carries the shared facts, an empty log and no identity', () => {
    const payload = draftPayload(base, new Date(), 'untitled-20261216-aaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(payload).toMatchObject({
      issues: [],
      ok: true,
      versions: [],
      leases: [],
      draft: true,
      sprite: base.sprite,
      hosting: base.hosting,
      defaultKit: base.defaultKit,
      room: base.room,
      auth: base.auth,
    });
    expect(payload.identity).toBeUndefined();
    expect(base.document.deck.id).toBe('blank');
  });

  it('gives two visits two drafts', () => {
    expect(draftPayload(base).deckId).not.toBe(draftPayload(base).deckId);
  });
});
