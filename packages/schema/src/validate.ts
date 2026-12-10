// validateDeck (SPEC 4.4): parses with Zod, applies migrations by schemaVersion, normalizes
// (layout defaults filled, slot names checked against the layout, block ids unique per slide,
// asset references resolved, section slide ids unique across the deck, an opener's sectionId
// equals its section and it is first, Text parsed and re-serialized so escapes are canonical),
// keeps `ext` on the three levels, rejects unknown fields elsewhere with `unknown_field` (a file
// of a newer minor keeps them, migrations.ts parseTolerant), and
// returns issues with JSON pointers. The input is the manifest plus the slide files, since a deck
// on disk is deck.json plus slides/<id>.json (SPEC 4.1).
import type { z } from 'zod';
import type { Block, BlockType } from './blocks.ts';
import { EMPTY_ASSET_REF } from './blocks.ts';
import { chartProblem } from './blocks/chart.ts';
import { tableSizeProblem } from './blocks/table.ts';
import { CATALOG, SLIDE_KIND_CATALOG, blockAssetRefs, blockTextPaths } from './catalog.ts';
import { attachedEndsOnSites, canAttach, isConnector, siteCount } from './connect.ts';
import type { Deck, DeckDocument, Slide, SlotName } from './deck.ts';
import {
  deckSchema,
  migrateLegacyTheme,
  normalizeLayout,
  slideBlocks,
  slideSchema,
  slotsForLayout,
} from './deck.ts';
import type { Severity } from './findings.ts';
import type { SlideId } from './ids.ts';
import type { KeptField } from './migrations.ts';
import {
  CURRENT_SCHEMA_MINOR,
  CURRENT_SCHEMA_VERSION,
  isRecord,
  migrate,
  parseTolerant,
} from './migrations.ts';
import { getAt, joinPointer, setAt } from './pointer.ts';
import { DITHER_NO_SOURCE_MESSAGE } from './blocks/dither.ts';
import { hasContinuousSource } from './assets.ts';
import { MOTION_LIMITS, effectSplit, splitUnitCount } from './motion.ts';
import type { Text } from './text.ts';
import {
  SLIDE_LINK_KEYWORDS,
  canonicalText,
  plainText,
  refusedLinksOf,
  slideLinksOf,
} from './text.ts';

export type IssueCode =
  | 'not_object'
  | 'invalid'
  | 'missing'
  | 'unknown_field'
  | 'ext'
  | 'migrated'
  /** a file of a newer major: this release cannot read it (RELIABILITY-19, hardening HR-O#5) */
  | 'upgrade_pending'
  /** a field of a newer minor this release does not know, kept and written back as it was (HR-O#5) */
  | 'kept'
  | 'duplicate_id'
  | 'slot'
  | 'reference'
  | 'unlisted'
  | 'opener'
  /** a freeform block without `pos`, or `pos` on a block outside a freeform slide's top level */
  | 'position'
  /** a table over 20 by 20, or a row without one cell per column (gslides-parity SPEC 7.3) */
  | 'table_size'
  /** a block link on a grammar text block, a slide link whose slide is not in the deck (SPEC 7.2.7, 7.2.8), or a run link outside https, http, mailto, tel and the slide link forms (SPEC-3 8.4) */
  | 'link'
  /** a block dither over an asset that carries a two tone treatment and no continuous source (gslides-parity SPEC-3 10.1) */
  | 'dither'
  /** a chart over 12 categories or 6 series, a ragged series, or a pie with several (gslides-parity SPEC-2 2.8.1) */
  | 'chart_size'
  /** a connector attached to a block that is missing, unpositioned or a line, a site out of range, or an end off its site (SPEC-2 2.4.7) */
  | 'connect'
  /** the deck's guides unsorted or repeated (SPEC-2 2.10) */
  | 'guides'
  /** a split effect on a block without text, or over 400 units (the slide clock, motion.ts) */
  | 'motion';

export type Issue = {
  code: IssueCode;
  severity: Severity;
  /** 'deck.json', 'slides/<id>.json', or 'slides/[n]' when the file has no readable id */
  file: string;
  /** JSON pointer inside the file; '' is the whole file */
  pointer: string;
  message: string;
};

export type ValidationResult = {
  /** true when no issue has severity 3 */
  ok: boolean;
  deck: Deck | null;
  slides: Record<SlideId, Slide>;
  issues: Issue[];
};

export type SlideValidation = { ok: boolean; slide: Slide | null; issues: Issue[] };

const DECK_FILE = 'deck.json';

function slideFile(id: string): string {
  return `slides/${id}.json`;
}

/** Maps Zod issues to Issue rows with JSON pointers; unrecognized keys become one row per key. */
export function zodIssues(error: z.ZodError, file: string): Issue[] {
  const out: Issue[] = [];
  for (const zodIssue of error.issues) {
    const path = zodIssue.path.map((segment) =>
      typeof segment === 'symbol' ? String(segment) : segment,
    );
    if (zodIssue.code === 'unrecognized_keys') {
      for (const key of zodIssue.keys) {
        out.push({
          code: 'unknown_field',
          severity: 3,
          file,
          pointer: joinPointer([...path, key]),
          message: `Unknown field "${key}"; unknown data survives only under ext on a slide, a block or an asset (SPEC 4.1)`,
        });
      }
      continue;
    }
    const missing = zodIssue.code === 'invalid_type' && /received undefined/.test(zodIssue.message);
    out.push({
      code: missing ? 'missing' : 'invalid',
      severity: 3,
      file,
      pointer: joinPointer(path),
      message: zodIssue.message,
    });
  }
  return out;
}

function issue(
  code: IssueCode,
  severity: Severity,
  file: string,
  pointer: string,
  message: string,
): Issue {
  return { code, severity, file, pointer, message };
}

function compareIssues(a: Issue, b: Issue): number {
  if (a.severity !== b.severity) return b.severity - a.severity;
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  if (a.pointer !== b.pointer) return a.pointer < b.pointer ? -1 : 1;
  return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
}

/** The refusal of a file of a newer major (RELIABILITY-19): this release reads it once it is the newer one. */
function upgradePending(file: string, ahead: number): Issue {
  return issue(
    'upgrade_pending',
    3,
    file,
    '/schemaVersion',
    `Written by a newer release (schemaVersion ${ahead}; this release reads ${CURRENT_SCHEMA_VERSION}); it opens again once that release is back`,
  );
}

/** One severity 1 line per field of a newer minor the tolerant parse kept (RELIABILITY-19). */
function keptIssues(file: string, kept: ReadonlyArray<KeptField>): Issue[] {
  return kept.map((field) =>
    issue(
      'kept',
      1,
      file,
      field.pointer,
      `Kept a field of a newer release (schemaMinor ${field.minor}; this release writes ${CURRENT_SCHEMA_MINOR}); it is written back unchanged`,
    ),
  );
}

/** Walks a block and its composite children; the callback gets the block and its pointer. */
export function walkBlocks(
  blocks: ReadonlyArray<Block>,
  basePointer: string,
  visit: (block: Block, pointer: string) => void,
): void {
  blocks.forEach((block, index) => {
    const pointer = `${basePointer}/${index}`;
    visit(block, pointer);
    if (block.type === 'composite') {
      block.cells.forEach((cell, cellIndex) => {
        walkBlocks(cell.blocks, `${pointer}/cells/${cellIndex}/blocks`, visit);
      });
    }
  });
}

/** The block lists of a slide with their pointers: slots for content, the plate otherwise. */
function blockLists(slide: Slide): { pointer: string; blocks: Block[] }[] {
  if (slide.kind === 'content') {
    return Object.entries(slide.slots).map(([slot, blocks]) => ({
      pointer: `/slots/${slot}`,
      blocks,
    }));
  }
  if (slide.kind === 'opener' || slide.kind === 'mood' || slide.kind === 'closing') {
    return [{ pointer: '/plate/blocks', blocks: slide.plate.blocks }];
  }
  return [];
}

/** Canonicalizes every Text on the slide in place (SPEC 4.4). */
export function canonicalizeSlideText(slide: Slide): void {
  for (const path of SLIDE_KIND_CATALOG[slide.kind].textPaths) {
    const value = getAt(slide, path);
    if (typeof value === 'string') setAt(slide, path, canonicalText(value));
  }
  for (const list of blockLists(slide)) {
    walkBlocks(list.blocks, list.pointer, (block) => {
      for (const path of blockTextPaths(block)) {
        const value = getAt(block, path);
        if (typeof value === 'string') setAt(block, path, canonicalText(value));
      }
    });
  }
}

/** Where `ext` records sit on a slide: the slide itself and every block. */
function extPointers(slide: Slide): string[] {
  const out: string[] = [];
  if (slide.ext !== undefined) out.push('/ext');
  for (const list of blockLists(slide)) {
    walkBlocks(list.blocks, list.pointer, (block, pointer) => {
      if (block.ext !== undefined) out.push(`${pointer}/ext`);
    });
  }
  return out;
}

/** A block pointer of the form /slots/<slot>/<index>: a top-level block of a content slide. */
const TOP_LEVEL_SLOT_BLOCK = /^\/slots\/[A-Za-z]+\/\d+$/;

/**
 * The grammar text blocks: a whole-box link is refused on them and a run link inside the Text is
 * the way (gslides-parity SPEC 7.2.7, "links on grammar text blocks' whole box"). Every other
 * block (pictures, shapes, boxes, text boxes, icons, diagrams, marks, tables) may carry `link`.
 */
export const LINK_REFUSED_BLOCK_TYPES: ReadonlySet<BlockType> = new Set<BlockType>([
  'heading',
  'paragraph',
  'credit',
  'rows',
  'plain',
  'refs',
  'say',
  'scales',
  'spec',
  'lang',
  'ladder',
  'swatches',
  'panel',
  'matrix',
]);

function normalizeSlide(slide: Slide, file: string, issues: Issue[]): void {
  const freeform = slide.kind === 'content' && slide.layout.type === 'freeform';
  if (slide.kind === 'content') {
    slide.layout = normalizeLayout(slide.layout);
    const allowed = slotsForLayout(slide.layout);
    for (const slot of Object.keys(slide.slots) as SlotName[]) {
      if (!allowed.includes(slot)) {
        issues.push(
          issue(
            'slot',
            3,
            file,
            `/slots/${slot}`,
            `Slot "${slot}" is not one of ${allowed.join(', ')} for layout ${slide.layout.type} (SPEC 4.2)`,
          ),
        );
      }
    }
  }
  const seen = new Map<string, string>();
  for (const list of blockLists(slide)) {
    walkBlocks(list.blocks, list.pointer, (block, pointer) => {
      // pos lives on the top-level blocks of a freeform slide and nowhere else (docs/freeform.md)
      const topLevel = TOP_LEVEL_SLOT_BLOCK.test(pointer);
      if (freeform && topLevel && block.pos === undefined) {
        issues.push(
          issue(
            'position',
            3,
            file,
            `${pointer}/pos`,
            `Block "${block.id}" needs a position box (pos) under the freeform layout (docs/freeform.md)`,
          ),
        );
      } else if (block.pos !== undefined && !(freeform && topLevel)) {
        issues.push(
          issue(
            'position',
            3,
            file,
            `${pointer}/pos`,
            `Block "${block.id}" carries pos, which only a top-level block of a freeform slide may (docs/freeform.md)`,
          ),
        );
      }
      // the positioned only fields (gslides-parity SPEC-2 0.41, 2.2.18, 2.2.19): grow writes pos.h,
      // valign places text inside a box, padding on a shape or a text box pads that box
      if (block.pos === undefined) {
        if ('autofit' in block && block.autofit === 'grow') {
          issues.push(
            issue(
              'position',
              3,
              file,
              `${pointer}/autofit`,
              `Block "${block.id}" sets autofit to grow, which writes the box height and needs a position box; none and shrink work without one`,
            ),
          );
        }
        if ('valign' in block && block.valign !== undefined) {
          issues.push(
            issue(
              'position',
              3,
              file,
              `${pointer}/valign`,
              `Block "${block.id}" sets valign, which places text inside a position box; the block has none`,
            ),
          );
        }
        if ((block.type === 'shape' || block.type === 'text') && block.padding !== undefined) {
          issues.push(
            issue(
              'position',
              3,
              file,
              `${pointer}/padding`,
              `Block "${block.id}" sets padding, which pads a position box; the block has none`,
            ),
          );
        }
      }
      const first = seen.get(block.id);
      if (first !== undefined) {
        issues.push(
          issue(
            'duplicate_id',
            3,
            file,
            `${pointer}/id`,
            `Block id "${block.id}" is already used at ${first} (SPEC 4.4)`,
          ),
        );
      } else {
        seen.set(block.id, pointer);
      }
      const allowedIn = CATALOG[block.type].allowedIn;
      const place = pointer.startsWith('/plate') ? 'plate' : 'content';
      if (!allowedIn.includes(place)) {
        issues.push(
          issue(
            'invalid',
            2,
            file,
            pointer,
            `A ${block.type} block belongs in ${allowedIn.join(' or ')} slots, not the ${place}`,
          ),
        );
      }
      if (block.type === 'table') {
        const problem = tableSizeProblem(block);
        if (problem !== null) {
          issues.push(
            issue('table_size', 3, file, `${pointer}${problem.pointer}`, problem.message),
          );
        }
      }
      if (block.type === 'chart') {
        const problem = chartProblem(block);
        if (problem !== null) {
          issues.push(
            issue('chart_size', 3, file, `${pointer}${problem.pointer}`, problem.message),
          );
        }
      }
      if (block.link !== undefined && LINK_REFUSED_BLOCK_TYPES.has(block.type)) {
        issues.push(
          issue(
            'link',
            3,
            file,
            `${pointer}/link`,
            `A ${block.type} block takes no whole-box link; write the link inside its Text as [text](url)`,
          ),
        );
      }
    });
  }
  checkConnectors(slide, file, issues);
  checkRunLinks(slide, file, issues);
  canonicalizeSlideText(slide);
}

/**
 * Every run link of the slide's Texts carries an allowed scheme (gslides-parity SPEC-3 8.4 layer
 * 3, 0.27): https, http, mailto, tel or a slide link form. Severity 3, so a `javascript:` or
 * `data:` link never reaches a stored file; the block level `link` is refused by its schema.
 */
function checkRunLinks(slide: Slide, file: string, issues: Issue[]): void {
  const refuse = (pointer: string, url: string): void => {
    issues.push(
      issue(
        'link',
        3,
        file,
        pointer,
        `The link ${JSON.stringify(url)} is refused: a link is https:, http:, mailto:, tel: or a slide link (#s/<id>, #next, #previous, #first, #last)`,
      ),
    );
  };
  for (const path of SLIDE_KIND_CATALOG[slide.kind].textPaths) {
    const value = getAt(slide, path);
    if (typeof value === 'string') for (const url of refusedLinksOf(value)) refuse(path, url);
  }
  for (const list of blockLists(slide)) {
    walkBlocks(list.blocks, list.pointer, (block, pointer) => {
      for (const path of blockTextPaths(block)) {
        const value = getAt(block, path);
        if (typeof value === 'string')
          for (const url of refusedLinksOf(value)) refuse(`${pointer}${path}`, url);
      }
    });
  }
}

/**
 * A connector's attachments (gslides-parity SPEC-2 2.4.7): the target is a top level block of the
 * same slide, positioned and not a line kind, and the site is under the target's site count
 * (severity 3, the write is refused); an attached end that lies more than a pixel off its site is
 * severity 2, because `followConnectors` keeps it there on every transport and a hand edited file
 * is a defect to read, not a refused document.
 */
function checkConnectors(slide: Slide, file: string, issues: Issue[]): void {
  if (slide.kind !== 'content' || slide.layout.type !== 'freeform') return;
  const blocks = slide.slots.main ?? [];
  const byId = new Map(blocks.map((block) => [block.id, block]));
  blocks.forEach((block, index) => {
    if (!isConnector(block) || block.connect === undefined) return;
    const pointer = `/slots/main/${index}/connect`;
    let complete = true;
    for (const which of ['start', 'end'] as const) {
      const attachment = block.connect[which];
      if (attachment === undefined) continue;
      const target = byId.get(attachment.block);
      if (target === undefined) {
        complete = false;
        issues.push(
          issue(
            'connect',
            3,
            file,
            `${pointer}/${which}/block`,
            `Connector "${block.id}" is attached to "${attachment.block}", which is not on slide "${slide.id}"`,
          ),
        );
        continue;
      }
      if (!canAttach(target)) {
        complete = false;
        issues.push(
          issue(
            'connect',
            3,
            file,
            `${pointer}/${which}/block`,
            `Connector "${block.id}" is attached to "${attachment.block}", which takes no connector: a target is a positioned block that is not a line`,
          ),
        );
        continue;
      }
      const count = siteCount(target);
      if (attachment.site >= count) {
        /* the vector round (docs/archive/rounds/VECTOR.md 2.2; vector/build/b2.md request 2): a stored index at
           or past the count reads as an unattached end on every transport (siteAt answers
           undefined, followConnectors leaves the end where it is), so the rule is a warning and
           the write goes through; a new attachment by action still meets attachConnector's refusal */
        issues.push(
          issue(
            'connect',
            2,
            file,
            `${pointer}/${which}/site`,
            `Connector "${block.id}" names site ${attachment.site} of "${attachment.block}", which has ${count} connection site(s); the end reads as an unattached end (docs/archive/rounds/VECTOR.md 2.2)`,
          ),
        );
      }
    }
    if (!complete) return;
    for (const off of attachedEndsOnSites(block, byId)) {
      issues.push(
        issue(
          'connect',
          2,
          file,
          `${pointer}/${off.end}`,
          `Connector "${block.id}" has its ${off.end} ${Math.round(off.distance)} px off the site it is attached to; line.set with connect moves it back`,
        ),
      );
    }
  });
}

/**
 * The effects' checks that need the slide's blocks (the slide clock, motion.ts; the schema holds
 * the rest): a split effect animates a text block's lines, words or glyphs, so a split on a block
 * without text is refused (severity 3), and a split over 400 units is a warning (severity 2),
 * because typing into the block must never be refused. An effect whose block is gone is not an
 * issue: two people can remove a block and edit its effects at once, and the compiler skips it.
 */
function checkMotion(slide: Slide, file: string, issues: Issue[]): void {
  if (slide.effects === undefined || slide.effects.length === 0) return;
  const blocks = new Map<string, Block>();
  for (const list of blockLists(slide))
    walkBlocks(list.blocks, list.pointer, (block) => {
      blocks.set(block.id, block);
    });
  slide.effects.forEach((effect, index) => {
    const split = effectSplit(effect);
    const block = blocks.get(effect.block);
    if (split === undefined || block === undefined) return;
    const paths = blockTextPaths(block);
    if (paths.length === 0) {
      issues.push(
        issue(
          'motion',
          3,
          file,
          `/effects/${index}`,
          `Effect "${effect.id}" splits block "${effect.block}", a ${block.type} block with no text; a text preset or split is for blocks that hold text`,
        ),
      );
      return;
    }
    const text = paths
      .map((path) => getAt(block, path))
      .filter((value): value is string => typeof value === 'string')
      .map((value) => plainText(value as Text))
      .join(' ');
    const units = splitUnitCount(text, split.by);
    if (units > MOTION_LIMITS.splitUnits)
      issues.push(
        issue(
          'motion',
          2,
          file,
          `/effects/${index}/split`,
          `Effect "${effect.id}" splits ${units} ${split.by}s; the slideshow animates at most ${MOTION_LIMITS.splitUnits} and shows the rest with the last one`,
        ),
      );
  });
}

/**
 * The slide links of a slide (gslides-parity SPEC 7.2.7, 7.2.8): every block `link` naming a
 * slide and every `#s/<id>` run link, with the pointer of the field that carries it. The four
 * keywords (next, previous, first, last) name positions and are never checked against the deck.
 */
export function slideLinkRefs(slide: Slide): { pointer: string; slideId: string }[] {
  const out: { pointer: string; slideId: string }[] = [];
  const keywords: ReadonlyArray<string> = SLIDE_LINK_KEYWORDS;
  const push = (pointer: string, target: string): void => {
    if (!keywords.includes(target)) out.push({ pointer, slideId: target });
  };
  for (const path of SLIDE_KIND_CATALOG[slide.kind].textPaths) {
    const value = getAt(slide, path);
    if (typeof value === 'string') for (const link of slideLinksOf(value)) push(path, link.slide);
  }
  for (const list of blockLists(slide)) {
    walkBlocks(list.blocks, list.pointer, (block, pointer) => {
      if (typeof block.link === 'object') push(`${pointer}/link/slide`, block.link.slide);
      for (const path of blockTextPaths(block)) {
        const value = getAt(block, path);
        if (typeof value === 'string')
          for (const link of slideLinksOf(value)) push(`${pointer}${path}`, link.slide);
      }
    });
  }
  return out;
}

/**
 * Validates one slide file alone: migration, schema, normalization. The file label is used in
 * the issues; it defaults to slides/<id>.json when the id is readable.
 */
export function validateSlide(input: unknown, fileLabel?: string): SlideValidation {
  const issues: Issue[] = [];
  if (!isRecord(input)) {
    return {
      ok: false,
      slide: null,
      issues: [
        issue('not_object', 3, fileLabel ?? 'slide', '', 'A slide file holds one JSON object'),
      ],
    };
  }
  const file = fileLabel ?? (typeof input.id === 'string' ? slideFile(input.id) : 'slide');
  const migrated = migrate(input, 'slide');
  if (migrated.ahead !== undefined) {
    issues.push(upgradePending(file, migrated.ahead));
    return { ok: false, slide: null, issues };
  }
  if (migrated.applied.length > 0) {
    issues.push(
      issue(
        'migrated',
        1,
        file,
        '/schemaVersion',
        `Migrated to schemaVersion ${migrated.applied.at(-1)}; the file changes on save`,
      ),
    );
  }
  for (const field of migrated.retired)
    issues.push(
      issue('migrated', 1, file, field.pointer, `${field.note}; the file changes on save`),
    );
  const parsed = parseTolerant(slideSchema, migrated.value);
  if (!parsed.success) {
    issues.push(...zodIssues(parsed.error, file));
    return { ok: false, slide: null, issues: issues.sort(compareIssues) };
  }
  issues.push(...keptIssues(file, parsed.kept));
  const slide = parsed.data;
  normalizeSlide(slide, file, issues);
  checkMotion(slide, file, issues);
  const ext = extPointers(slide);
  if (ext.length > 0) {
    issues.push(
      issue('ext', 1, file, ext[0] ?? '/ext', `ext data kept at ${ext.join(', ')} (SPEC 4.1)`),
    );
  }
  issues.sort(compareIssues);
  return { ok: !issues.some((row) => row.severity === 3), slide, issues };
}

/** Validates the manifest alone. */
export function validateManifest(input: unknown): {
  ok: boolean;
  deck: Deck | null;
  issues: Issue[];
} {
  const issues: Issue[] = [];
  if (!isRecord(input)) {
    return {
      ok: false,
      deck: null,
      issues: [issue('not_object', 3, DECK_FILE, '', 'deck.json holds one JSON object')],
    };
  }
  const migrated = migrate(input, 'deck');
  if (migrated.ahead !== undefined) {
    issues.push(upgradePending(DECK_FILE, migrated.ahead));
    return { ok: false, deck: null, issues };
  }
  if (migrated.applied.length > 0) {
    issues.push(
      issue(
        'migrated',
        1,
        DECK_FILE,
        '/schemaVersion',
        `Migrated to schemaVersion ${migrated.applied.at(-1)}; the file changes on save`,
      ),
    );
  }
  for (const field of migrated.retired)
    issues.push(
      issue('migrated', 1, DECK_FILE, field.pointer, `${field.note}; the file changes on save`),
    );
  const parsed = parseTolerant(deckSchema, migrated.value);
  if (!parsed.success) {
    issues.push(...zodIssues(parsed.error, DECK_FILE));
    return { ok: false, deck: null, issues: issues.sort(compareIssues) };
  }
  issues.push(...keptIssues(DECK_FILE, parsed.kept));
  const deck = parsed.data;
  // the design round's theme migration (docs/DESIGN.md 7.9): the legacy id is mapped once and the
  // deck carries the new id from its next save
  const theme = migrateLegacyTheme(deck);
  if (theme !== null)
    issues.push(
      issue(
        'migrated',
        1,
        DECK_FILE,
        '/theme',
        `Theme gt-ink-paper read as ${theme.theme}${theme.appearance !== undefined ? `, appearance ${theme.appearance} written` : ''}${theme.dropped.length > 0 ? `, kit fields equal to the theme dropped (${theme.dropped.join(', ')})` : ''}${theme.written.length > 0 ? `, kit fields the deck drew written (${theme.written.join(', ')})` : ''}; the file changes on save`,
      ),
    );
  const seen = new Map<string, string>();
  deck.sections.forEach((section, si) => {
    section.slideIds.forEach((slideId, ii) => {
      const pointer = `/sections/${si}/slideIds/${ii}`;
      const first = seen.get(slideId);
      if (first !== undefined) {
        issues.push(
          issue(
            'duplicate_id',
            3,
            DECK_FILE,
            pointer,
            `Slide "${slideId}" is already listed at ${first} (SPEC 4.4)`,
          ),
        );
      } else {
        seen.set(slideId, pointer);
      }
    });
  });
  const sectionIds = new Set<string>();
  deck.sections.forEach((section, si) => {
    if (sectionIds.has(section.id)) {
      issues.push(
        issue(
          'duplicate_id',
          3,
          DECK_FILE,
          `/sections/${si}/id`,
          `Section id "${section.id}" is repeated`,
        ),
      );
    }
    sectionIds.add(section.id);
  });
  // the guides are sorted and distinct on each axis (gslides-parity SPEC-2 2.10); the schema keeps
  // them inside the sheet
  for (const axis of ['x', 'y'] as const) {
    const list = deck.guides?.[axis];
    if (list === undefined) continue;
    for (let i = 1; i < list.length; i += 1) {
      const previous = list[i - 1] ?? 0;
      const current = list[i] ?? 0;
      if (current <= previous) {
        issues.push(
          issue(
            'guides',
            3,
            DECK_FILE,
            `/guides/${axis}/${i}`,
            current === previous
              ? `Guide ${current} is listed twice on the ${axis} axis; deck.guides writes each position once`
              : `The ${axis} guides are not sorted: ${current} follows ${previous}; deck.guides writes them in order`,
          ),
        );
        break;
      }
    }
  }
  for (const [key, asset] of Object.entries(deck.assets)) {
    if (asset.id !== key) {
      issues.push(
        issue(
          'invalid',
          3,
          DECK_FILE,
          `/assets/${key}/id`,
          `Asset id "${asset.id}" must equal its key "${key}"`,
        ),
      );
    }
    if (asset.ext !== undefined) {
      issues.push(issue('ext', 1, DECK_FILE, `/assets/${key}/ext`, `ext data kept (SPEC 4.1)`));
    }
  }
  issues.sort(compareIssues);
  return { ok: !issues.some((row) => row.severity === 3), deck, issues };
}

/** The accepted input shape: the manifest and the slide files, as an array or keyed by id. */
export type DeckInput = { deck: unknown; slides: unknown[] | Record<string, unknown> };

function slideEntries(slides: unknown): { label: string | undefined; value: unknown }[] {
  if (Array.isArray(slides)) return slides.map((value) => ({ label: undefined, value }));
  if (isRecord(slides)) {
    return Object.entries(slides).map(([key, value]) => ({ label: slideFile(key), value }));
  }
  return [];
}

/**
 * Validates a whole deck: the manifest, every slide, and the cross references between them.
 * `ok` is false when any issue has severity 3; `deck` is null only when the manifest itself
 * failed to parse.
 */
export function validateDeck(input: unknown): ValidationResult {
  if (!isRecord(input) || !('deck' in input)) {
    return {
      ok: false,
      deck: null,
      slides: {},
      issues: [
        issue(
          'not_object',
          3,
          DECK_FILE,
          '',
          'validateDeck takes { deck, slides }: the manifest and the slide files',
        ),
      ],
    };
  }
  const manifest = validateManifest(input.deck);
  const issues = [...manifest.issues];
  const slides: Record<SlideId, Slide> = {};
  const entries = slideEntries(input.slides);
  if (!Array.isArray(input.slides) && !isRecord(input.slides)) {
    issues.push(
      issue(
        'invalid',
        3,
        'slides',
        '',
        'slides must be an array of slide files or a record keyed by id',
      ),
    );
  }
  entries.forEach((entry, index) => {
    const label =
      entry.label ??
      (isRecord(entry.value) && typeof entry.value.id === 'string'
        ? undefined
        : `slides/[${index}]`);
    const result = validateSlide(entry.value, label);
    issues.push(...result.issues);
    if (result.slide === null) return;
    if (entry.label !== undefined && entry.label !== slideFile(result.slide.id)) {
      issues.push(
        issue(
          'invalid',
          3,
          entry.label,
          '/id',
          `Slide id "${result.slide.id}" must match its file name (SPEC 4.1)`,
        ),
      );
    }
    if (slides[result.slide.id] !== undefined) {
      issues.push(
        issue(
          'duplicate_id',
          3,
          slideFile(result.slide.id),
          '/id',
          `Slide id "${result.slide.id}" is used by two files`,
        ),
      );
      return;
    }
    slides[result.slide.id] = result.slide;
  });

  const deck = manifest.deck;
  if (deck !== null) {
    const listed = new Set<string>();
    deck.sections.forEach((section, si) => {
      section.slideIds.forEach((slideId, ii) => {
        listed.add(slideId);
        const slide = slides[slideId];
        if (slide === undefined) {
          issues.push(
            issue(
              'reference',
              3,
              DECK_FILE,
              `/sections/${si}/slideIds/${ii}`,
              `No slide file for "${slideId}" (${slideFile(slideId)})`,
            ),
          );
          return;
        }
        if (slide.kind === 'opener') {
          if (ii !== 0) {
            issues.push(
              issue(
                'opener',
                3,
                DECK_FILE,
                `/sections/${si}/slideIds/${ii}`,
                `Opener "${slideId}" must be first in its section (SPEC 4.4)`,
              ),
            );
          }
          if (slide.sectionId !== section.id) {
            issues.push(
              issue(
                'opener',
                3,
                slideFile(slideId),
                '/sectionId',
                `Opener sectionId "${slide.sectionId}" must equal its section "${section.id}" (SPEC 4.4)`,
              ),
            );
          }
        }
      });
    });
    for (const slide of Object.values(slides)) {
      if (!listed.has(slide.id)) {
        issues.push(
          issue(
            'unlisted',
            2,
            slideFile(slide.id),
            '',
            `Slide "${slide.id}" is in no section and will not render`,
          ),
        );
      }
      issues.push(...slideReferenceIssues(slide, deck, listed));
    }
  }

  issues.sort(compareIssues);
  return { ok: !issues.some((row) => row.severity === 3), deck, slides, issues };
}

/**
 * A slide's references into the manifest (validateDeck's per slide pass): the picture of an
 * opener, a mood or a closing slide and every block's asset name an asset of deck.json, a block
 * dither has a continuous source, and a slide link names a listed slide (severity 2).
 */
function slideReferenceIssues(slide: Slide, deck: Deck, listed: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = [];
  const file = slideFile(slide.id);
  if (slide.kind === 'opener' || slide.kind === 'mood' || slide.kind === 'closing') {
    /* the empty reference is the theme's ground (docs/DESIGN.md 7.7), not a missing asset */
    if (slide.picture.asset !== EMPTY_ASSET_REF && deck.assets[slide.picture.asset] === undefined) {
      issues.push(
        issue(
          'reference',
          3,
          file,
          '/picture/asset',
          `Asset "${slide.picture.asset}" is not in deck.json`,
        ),
      );
    }
  }
  for (const list of blockLists(slide)) {
    walkBlocks(list.blocks, list.pointer, (block, pointer) => {
      for (const ref of blockAssetRefs(block)) {
        if (ref.assetId !== '' && deck.assets[ref.assetId] === undefined) {
          issues.push(
            issue(
              'reference',
              3,
              file,
              `${pointer}${ref.path}`,
              `Asset "${ref.assetId}" is not in deck.json`,
            ),
          );
        }
      }
      // a block dither needs a continuous source: the committed two tone twins cannot be
      // re-toned (gslides-parity SPEC-3 10.1); asset.add --replace-source attaches one
      if ((block.type === 'picture' || block.type === 'shot') && block.dither !== undefined) {
        const asset = deck.assets[block.asset];
        if (asset !== undefined && !hasContinuousSource(asset)) {
          issues.push(
            issue(
              'dither',
              3,
              file,
              `${pointer}/dither`,
              `Block "${block.id}" dithers asset "${asset.id}": ${DITHER_NO_SOURCE_MESSAGE}`,
            ),
          );
        }
      }
    });
  }
  // slide links name a slide the deck lists (gslides-parity SPEC 7.2.7, 7.2.8); severity 2, so a
  // link to a slide that was removed reads as a defect and not as a refused file
  for (const ref of slideLinkRefs(slide)) {
    if (!listed.has(ref.slideId)) {
      issues.push(
        issue(
          'link',
          2,
          file,
          ref.pointer,
          `Slide link to "${ref.slideId}", which is not in the deck; link a listed slide id, or next, previous, first or last`,
        ),
      );
    }
  }
  return issues;
}

const NO_IDS: ReadonlySet<string> = new Set();

/**
 * The validation of a write that changed the given slides and, at most, the manifest's title
 * (hardening HR-RT#5a, RUST-1): each slide through `validateSlide`, its place in its section when
 * it is an opener, and its references into the manifest (`slideReferenceIssues`); the manifest
 * through `validateManifest` when `manifestChanged`. The rest of the deck is the document the
 * admission already validated, so a write of one slide costs that slide and not the deck. The
 * blocking issues and their order are `validateDocument`'s for such a write on a valid deck; the
 * parity test (packages/realtime admission-parity.test.ts) holds the two equal. The issues of
 * untouched slides are not read.
 */
export function validateTouched(
  document: DeckDocument,
  slideIds: ReadonlyArray<SlideId>,
  manifestChanged: boolean,
): { ok: boolean; issues: Issue[] } {
  const issues: Issue[] = [];
  const deck = document.deck;
  if (manifestChanged) issues.push(...validateManifest(deck).issues);
  let listed: Set<string> | null = null;
  for (const id of slideIds) {
    const raw = document.slides[id];
    if (raw === undefined) continue;
    const result = validateSlide(raw);
    issues.push(...result.issues);
    const slide = result.slide;
    if (slide === null) {
      deck.sections.forEach((section, si) => {
        const ii = section.slideIds.indexOf(id);
        if (ii >= 0)
          issues.push(
            issue(
              'reference',
              3,
              DECK_FILE,
              `/sections/${si}/slideIds/${ii}`,
              `No slide file for "${id}" (${slideFile(id)})`,
            ),
          );
      });
      continue;
    }
    if (slide.kind === 'opener') {
      deck.sections.forEach((section, si) => {
        const ii = section.slideIds.indexOf(id);
        if (ii < 0) return;
        if (ii !== 0)
          issues.push(
            issue(
              'opener',
              3,
              DECK_FILE,
              `/sections/${si}/slideIds/${ii}`,
              `Opener "${id}" must be first in its section (SPEC 4.4)`,
            ),
          );
        if (slide.sectionId !== section.id)
          issues.push(
            issue(
              'opener',
              3,
              slideFile(id),
              '/sectionId',
              `Opener sectionId "${slide.sectionId}" must equal its section "${section.id}" (SPEC 4.4)`,
            ),
          );
      });
    }
    if (!deck.sections.some((section) => section.slideIds.includes(slide.id)))
      issues.push(
        issue(
          'unlisted',
          2,
          slideFile(slide.id),
          '',
          `Slide "${slide.id}" is in no section and will not render`,
        ),
      );
    // the listed ids are read for a slide's links alone, so a slide without one costs no set
    if (slideLinkRefs(slide).length > 0)
      listed ??= new Set(deck.sections.flatMap((section) => section.slideIds));
    issues.push(...slideReferenceIssues(slide, deck, listed ?? NO_IDS));
  }
  issues.sort(compareIssues);
  return { ok: !issues.some((row) => row.severity === 3), issues };
}

/** Validates an in-memory document; the reducer calls this after every write. */
export function validateDocument(document: DeckDocument): ValidationResult {
  return validateDeck({ deck: document.deck, slides: Object.values(document.slides) });
}

/** Severity 3 issues only, the ones that make `ok` false. */
export function blockingIssues(issues: ReadonlyArray<Issue>): Issue[] {
  return issues.filter((row) => row.severity === 3);
}

/** The blocks of every slide with their addresses, a convenience for callers of the validator. */
export function documentBlocks(
  document: DeckDocument,
): { slideId: SlideId; slot: SlotName | 'plate'; block: Block }[] {
  return Object.values(document.slides).flatMap((slide) =>
    slideBlocks(slide).map(({ slot, block }) => ({ slideId: slide.id, slot, block })),
  );
}
