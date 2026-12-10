// The migration test of gslides-parity SPEC 7.8 and SPEC-2 7.8: SCHEMA_VERSION stays 1 and every
// field the rounds added is optional, so `migrate` on the committed GT deck, the GT template, the
// blank template and the round one fixture deck (`__fixtures__/gslides-r1`, the a65b313 copy of
// decks/fixture/gslides) returns documents deep equal to their inputs, and every file validates
// unchanged. A removed field (`RETIRED`: the timed advance, 2026-11-16) is dropped on read with a
// `migrated` issue, and a version record that wrote it still replays.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SCHEMA_VERSION } from './deck.ts';
import { CURRENT_SCHEMA_VERSION, MIGRATIONS, migrate, migrateMutations } from './migrations.ts';
import { canonicalTextParses } from './text.ts';
import { validateDeck } from './validate.ts';

const DECKS = join(import.meta.dirname, '..', '..', '..', 'decks');

const COMMITTED = [
  { name: 'the GT deck', dir: join(DECKS, 'gt-brand') },
  { name: 'the GT template', dir: join(DECKS, 'templates', 'gt-brand') },
  { name: 'the blank template', dir: join(DECKS, 'templates', 'blank') },
  // the round one fixture deck as committed at a65b313, before round two grew decks/fixture/gslides
  // (gslides-parity MILESTONES-2 B1 item 6): every round two field is optional, so it reads unchanged
  {
    name: 'the round one fixture deck',
    dir: join(import.meta.dirname, '__fixtures__', 'gslides-r1'),
  },
];

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
}

function slideFiles(dir: string): string[] {
  return readdirSync(join(dir, 'slides'))
    .filter((file) => file.endsWith('.json'))
    .sort();
}

describe('the schema version', () => {
  it('stays at 1 with the one stamping migration (SPEC 7.1 rule 1)', () => {
    expect(SCHEMA_VERSION).toBe(1);
    expect(CURRENT_SCHEMA_VERSION).toBe(1);
    expect(MIGRATIONS.map((step) => [step.from, step.to])).toEqual([[0, 1]]);
  });
});

describe.each(COMMITTED)('migrate on $name', ({ dir }) => {
  it('returns the manifest and every slide unchanged, with nothing applied', () => {
    expect(existsSync(join(dir, 'deck.json'))).toBe(true);
    const manifest = readJson(join(dir, 'deck.json'));
    const migratedDeck = migrate(manifest, 'deck');
    expect(migratedDeck.applied).toEqual([]);
    expect(migratedDeck.retired).toEqual([]);
    expect(migratedDeck.ahead).toBeUndefined();
    expect(migratedDeck.value).toEqual(manifest);
    for (const file of slideFiles(dir)) {
      const slide = readJson(join(dir, 'slides', file));
      const migrated = migrate(slide, 'slide');
      expect(migrated.applied, file).toEqual([]);
      expect(migrated.retired, file).toEqual([]);
      expect(migrated.value, file).toEqual(slide);
    }
  });

  it('validates with no severity 3 issue and no migrated issue', () => {
    const manifest = readJson(join(dir, 'deck.json'));
    const slides: Record<string, unknown> = {};
    for (const file of slideFiles(dir))
      slides[file.slice(0, -'.json'.length)] = readJson(join(dir, 'slides', file));
    const result = validateDeck({ deck: manifest, slides });
    expect(result.ok, result.issues.map((issue) => issue.message).join('; ')).toBe(true);
    /* the design round's theme migration (docs/DESIGN.md 7.9) maps the fixture's gt-ink-paper once;
       no schemaVersion migration runs */
    expect(
      result.issues.filter((issue) => issue.code === 'migrated' && issue.pointer !== '/theme'),
    ).toEqual([]);
    expect(result.deck?.theme).not.toBe('gt-ink-paper');
  });
});

describe('the timed advance, removed on 2026-11-16', () => {
  const dir = join(DECKS, 'templates', 'blank');
  const stored = () => ({
    deck: {
      ...readJson(join(dir, 'deck.json')),
      defaults: { appearance: 'light', advance: { afterMs: 5000 } },
    },
    slides: {
      title: { ...readJson(join(dir, 'slides', 'title.json')), advance: { afterMs: 2000 } },
    },
  });

  it('is dropped from a slide and from the deck defaults, the input untouched', () => {
    const input = stored();
    const slide = migrate(input.slides.title, 'slide');
    expect(slide.applied).toEqual([]);
    expect(slide.retired.map((row) => row.pointer)).toEqual(['/advance']);
    expect(slide.value).not.toHaveProperty('advance');
    expect(input.slides.title).toHaveProperty('advance');
    const deck = migrate(input.deck, 'deck');
    expect(deck.retired.map((row) => row.pointer)).toEqual(['/defaults/advance']);
    expect(deck.value.defaults).toEqual({ appearance: 'light' });
    expect(input.deck.defaults).toHaveProperty('advance');
  });

  it('leaves a deck that carried it valid, with a migrated issue per field and no advance', () => {
    const result = validateDeck(stored());
    expect(result.ok, result.issues.map((issue) => issue.message).join('; ')).toBe(true);
    expect(
      result.issues
        .filter((issue) => issue.code === 'migrated')
        .map((issue) => [issue.file, issue.pointer, issue.severity]),
    ).toEqual([
      ['deck.json', '/defaults/advance', 1],
      ['slides/title.json', '/advance', 1],
    ]);
    expect(result.deck?.defaults).toEqual({ appearance: 'light' });
    expect(result.slides.title).not.toHaveProperty('advance');
  });

  it('keeps a version record that wrote it replayable: the sets become unsets of a field no file has', () => {
    const slide = { ...readJson(join(dir, 'slides', 'title.json')), advance: { afterMs: 2000 } };
    const list = [
      { op: 'slide.set', slideId: 'title', path: '/advance', value: { afterMs: 5000 } },
      { op: 'slide.set', slideId: 'title', path: '/advance/afterMs', value: 3000 },
      { op: 'deck.set', path: '/defaults/advance', value: { afterMs: 5000 } },
      { op: 'slide.set', slideId: 'title', path: '/advance' },
      { op: 'slide.insert', slide, index: 0 },
      { op: 'slide.set', slideId: 'title', path: '/transition', value: { name: 'none' } },
      { op: 'deck.set', path: '/defaults/appearance', value: 'dark' },
    ];
    expect(migrateMutations(list)).toEqual([
      { op: 'slide.set', slideId: 'title', path: '/advance' },
      { op: 'slide.set', slideId: 'title', path: '/advance/afterMs' },
      { op: 'deck.set', path: '/defaults/advance' },
      { op: 'slide.set', slideId: 'title', path: '/advance' },
      { op: 'slide.insert', slide: readJson(join(dir, 'slides', 'title.json')), index: 0 },
      { op: 'slide.set', slideId: 'title', path: '/transition', value: { name: 'none' } },
      { op: 'deck.set', path: '/defaults/appearance', value: 'dark' },
    ]);
    expect(list[0]).toHaveProperty('value');
  });
});

describe('the blank template', () => {
  it('is one title slide with empty placeholders in the Simple theme, light, with no kit and no pictures (docs/DESIGN.md 7.3, 7.7)', () => {
    const dir = join(DECKS, 'templates', 'blank');
    const manifest = readJson(join(dir, 'deck.json')) as {
      title: string;
      theme: string;
      brand?: unknown;
      defaults?: { appearance?: string };
      assets: Record<string, unknown>;
    };
    expect(manifest.title).toBe('Untitled presentation');
    expect(manifest.theme).toBe('simple');
    expect(manifest.brand).toBeUndefined();
    expect(manifest.defaults?.appearance).toBe('light');
    expect(manifest.assets).toEqual({});
    expect(existsSync(join(dir, 'assets'))).toBe(false);
    const slide = readJson(join(dir, 'slides', 'title.json'));
    expect(slide).toMatchObject({ kind: 'title', heading: '', lead: '', template: 'title' });
    expect(slideFiles(dir)).toEqual(['title.json']);
  });
});

describe('the canonical Text memo (HR-RT#16, RUST-7)', () => {
  it('parses each distinct Text of the GT deck once over ten validations', () => {
    const dir = join(DECKS, 'gt-brand');
    const input = () => {
      const slides: Record<string, unknown> = {};
      for (const file of slideFiles(dir))
        slides[file.slice(0, -'.json'.length)] = readJson(join(dir, 'slides', file));
      return { deck: readJson(join(dir, 'deck.json')), slides };
    };
    const first = validateDeck(input());
    const afterFirst = canonicalTextParses();
    for (let i = 1; i < 10; i += 1) expect(validateDeck(input()).deck).toEqual(first.deck);
    expect(canonicalTextParses()).toBe(afterFirst);
  });
});
