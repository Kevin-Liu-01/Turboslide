import { describe, expect, test } from 'vitest';

import {
  CHROME_ALLOW,
  DECK_CHROME,
  SHELL_CHROME,
  TURBOSLIDE_CHROME,
  auditDocument,
  failingAudit,
  formatAudit,
  probeState,
} from './chrome.ts';
import type { AuditResult } from './chrome.ts';

const empty: AuditResult = {
  total: 0,
  doubles: [],
  junctions: [],
  colors: [],
  missing: [],
  selfStacks: [],
  invisibles: [],
  roles: null,
};

describe('chrome audit configuration', () => {
  test("the allow list is the deck's five devices, the selection ring and the two ringed frames (SPEC 2.2)", () => {
    // ts-card-frame (the filmstrip card, gslides-parity SPEC 1.1: "the current card ringed in
    // --pt-ink at 2 px") and ts-themes-frame (the Themes panel tile, SPEC 5.7: "the current one
    // ringed") are devices in the sense of the deck's thumb-frame and page-frame: one frame with
    // the current item's ring drawn outside it, two parallel strokes by design.
    expect([...CHROME_ALLOW]).toEqual([
      'sheet',
      'thumb-frame',
      'page-frame',
      'pt-tile',
      'pt-preview',
      'ts-select',
      'ts-card-frame',
      'ts-themes-frame',
    ]);
  });

  test('the scopes read the prefixed tokens first and keep the rendered sheet as content', () => {
    /* --pt-hair-on-ink joined in the return round as a role of its own: the hairline over a solid
       ink ground, read near an active state like ink (docs/archive/rounds/RETURN.md 4.1 rule 3) */
    expect(SHELL_CHROME.tokens.hair).toEqual(['--pt-hair', '--hair']);
    expect(SHELL_CHROME.tokens.hairOnInk).toEqual(['--pt-hair-on-ink']);
    /* the interface draws no line, so its scope gives a border no hairline role to take */
    expect(Object.keys(TURBOSLIDE_CHROME.tokens)).toEqual(['ink', 'paper', 'select', 'guide']);
    expect(TURBOSLIDE_CHROME.content).toContain('.ts-sheet');
    expect(TURBOSLIDE_CHROME.roots).toContain('.pt-viewer');
    expect(DECK_CHROME.prefix).toBeNull();
  });

  test('the selection colour and the guide colour are roles allowed on the canvas selection surfaces alone (round four, ruling 1)', () => {
    // the two tokens of tokens.css join the colour allow list by name; the studio scope names the
    // elements that may draw them, and the shell and deck scopes name none
    expect(SHELL_CHROME.tokens.select).toEqual(['--pt-select']);
    expect(SHELL_CHROME.tokens.guide).toEqual(['--pt-guide']);
    for (const owner of [
      '.ts-select',
      '.ts-select-chip',
      '.ts-hover',
      '.ts-handle',
      '.ts-marquee',
      '.ts-group',
      '.ts-crop-frame',
    ])
      expect(TURBOSLIDE_CHROME.select).toContain(owner);
    expect(TURBOSLIDE_CHROME.guides).toBe('.ts-guide');
    expect(SHELL_CHROME.select).toBeUndefined();
    expect(DECK_CHROME.select).toBeUndefined();
    // the collaborator hues are unchanged: the remote outlines keep the six hues
    expect(TURBOSLIDE_CHROME.collabColors).toHaveLength(8);
  });

  test('the in-page functions are self-contained so Playwright can serialize them', () => {
    for (const fn of [auditDocument, probeState]) {
      const source = fn.toString();
      for (const name of [
        'CHROME_ALLOW',
        'SHELL_CHROME',
        'TURBOSLIDE_CHROME',
        'DECK_CHROME',
        'failingAudit',
        'formatAudit',
        'import(',
        'require(',
      ]) {
        expect(source.includes(name), `${fn.name} references ${name}`).toBe(false);
      }
    }
  });

  test('failing and formatting follow lint-lines.mjs', () => {
    expect(failingAudit(empty)).toBe(false);
    expect(
      failingAudit({
        ...empty,
        selfStacks: [{ owner: 'pt-row', side: 'bottom', at: 10, len: 40 }],
      }),
    ).toBe(false);
    const bad: AuditResult = {
      ...empty,
      doubles: [{ orient: 'h', at: 52, gap: 1, a: 'pt-toolbar', b: 'pt-sb', span: 300 }],
      colors: [
        {
          kind: 'border',
          owner: 'pt-x',
          side: 'top',
          color: 'rgb(255, 0, 0)',
          role: 'none',
          at: 10,
        },
      ],
    };
    expect(failingAudit(bad)).toBe(true);
    expect(formatAudit(bad)).toEqual([
      '  double h@52 gap 1: pt-toolbar | pt-sb (300px)',
      '  color border top of pt-x @10: rgb(255, 0, 0) (none)',
    ]);
  });

  test('the one rail check runs on /home, /decks and Not found and fails once the brand lint enforces (NEXT.md 4.1.3 item 25)', () => {
    expect(TURBOSLIDE_CHROME.rails).toBe('.ts-site, .ts-home-page, .ts-notfound');
    const one: AuditResult = {
      ...empty,
      rails: {
        page: 'ts-site',
        min: 1200,
        left: [168],
        right: [1272],
        owners: ['a', 'b'],
        double: false,
      },
    };
    const two: AuditResult = {
      ...empty,
      rails: {
        page: 'ts-site',
        min: 1200,
        left: [158, 168],
        right: [1272],
        owners: ['ts-rail-outer', 'ts-rail', 'ts-rail'],
        double: true,
      },
    };
    expect(failingAudit(one, 'enforce')).toBe(false);
    expect(failingAudit(two, 'report')).toBe(false);
    expect(failingAudit(two, 'enforce')).toBe(true);
    expect(formatAudit(two)).toEqual([
      '  rails on ts-site: left [158, 168] right [1272], two rails on one side (ts-rail-outer | ts-rail | ts-rail)',
    ]);
  });
});
