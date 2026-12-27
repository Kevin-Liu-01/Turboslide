// Inline text editing on the stage (SPEC 6.4; gslides-parity SPEC 7.2.15, 7.4, 10.2): the run
// element itself is `contenteditable` for the session, the caret lands where the reader clicked,
// typing becomes one `text.splice` per 100 ms pause (a burst, gslides-parity SPEC-3 3.1, 3.6; the
// undo grouping of 400 ms is the route's), so a collaborator sees the words as they are typed,
// Enter breaks a paragraph in the four multiline pointers and commits elsewhere, Esc commits and
// hands the block back to the Editor, Tab and Shift Tab hand the next cell of a table to the
// Editor, `BR` and the renderer's `.para` spans read back as `\n`, and `spellcheck` stays on so
// the browser underlines misspellings. The commit rebuilds the four-rule markup from the edited
// DOM through the runs (SPEC 4.2: parseText and serializeRuns are the one parser), one paragraph
// at a time so the stored form is canonical (schema/text.ts canonicalText). A standalone GT typed
// into the text becomes the mark at once and the document keeps the letters. The pure walk
// (runsFromNode, paragraphsFromNode, textFromNode, textDiff, textBurstMutation, the cell and list
// helpers) runs over a structural node type so inline-text.test.ts pins the round trip in Node;
// the component owns the DOM. The run toolbar of the editor depth round is gone: Google's text
// controls sit on the toolbar tail (SPEC 3.2), and the link popover stays on Cmd K.
import type { FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useContext, useLayoutEffect, useRef, useState } from 'react';

import { renderParagraphs } from '@turboslide/render/blocks/prompt';
import { GT_WORD_HTML } from '@turboslide/render/text';
import type { Block } from '@turboslide/schema/blocks';
import type { TableBlock } from '@turboslide/schema/blocks/table';
import type { Color } from '@turboslide/schema/color';
import type { Slide } from '@turboslide/schema/deck';
import type { Mutation } from '@turboslide/schema/mutations';
import { slideFieldOf, slideFieldPath } from '@turboslide/schema/mutations';
import { getAt } from '@turboslide/schema/pointer';
import type { Box } from '@turboslide/schema/render';
import {
  canonicalText,
  flagDiffs,
  mergeRuns,
  parseText,
  plainLength,
  serializeRuns,
  SLIDE_LINK_KEYWORDS,
  slideLinkTarget,
  slideLinkUrl,
  spliceText,
} from '@turboslide/schema/text';
import type { Run, RunMarks, SlideLinkKeyword, Text as Markup } from '@turboslide/schema/text';

import { bracketOf } from './keys';
import { NOT_EXIT_COPY } from './reduce-motion';
import {
  addressRangeAt,
  colorFromCss,
  colorRange,
  detectLinkBefore,
  linkExtentAt,
  linkOfRange,
  linkRange,
  marksOf,
  normalizeLinkInput,
  toggleMark,
  wordRangeAt,
} from './marks';
import type { ToggleMark } from './marks';
import { SelectSlot } from './select-slot';
import { blockById, cellPointer, listItemPointer } from './Selection';
import { tableRowsAddedMutation } from './table-fit';

import './InlineText.css';

/** The shape of a DOM node the walk reads; real Nodes satisfy it, and the tests build plain objects. */
export type RunNode = {
  nodeType: number;
  nodeValue?: string | null;
  nodeName: string;
  childNodes: ArrayLike<RunNode>;
  getAttribute?: (name: string) => string | null;
  classList?: { contains: (name: string) => boolean };
};

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

/** The class of the mark span the renderer writes (render/text.ts GT_WORD_HTML). */
export const GT_WORD_CLASS = 'gt-word';

/** The class the renderer gives one paragraph of a multiline Text (gslides-parity SPEC 7.2.9). */
export const PARA_CLASS = 'para';

/**
 * The pause after the last keystroke before the typing is one write: 100 ms on the multiplayer
 * path (gslides-parity SPEC-3 3.6, 3.9: "typing 100 ms"); the undo grouping keeps its own 400 ms
 * rule in the editor's controller (SPEC 7.2.15).
 */
export const TEXT_BURST_MS = 100;
/** The undo grouping window: consecutive bursts inside it are one Cmd Z (gslides-parity SPEC 7.2.15, SPEC-3 3.6). */
export const TEXT_UNDO_GROUP_MS = 400;

/** The elements the browser or the renderer use as paragraph boxes inside an editable run. */
const PARAGRAPH_ELEMENTS = new Set(['DIV', 'P', 'LI']);

/** The marks the walk carries down the tree: bold, the link and the five span marks with the two colours (SPEC-2 7.2). */
type Flags = {
  b?: true;
  link?: string;
  i?: true;
  u?: true;
  s?: true;
  sup?: true;
  sub?: true;
  color?: Color;
  hl?: Color;
  /** the run's own size in px (docs/archive/rounds/POLISH.md 2.3 item 16) */
  size?: number;
};

/** The marks of a flags record as a run carries them. */
function markFlags(flags: Flags): Partial<Run> {
  const out: Partial<Run> = {};
  if (flags.b) out.b = true;
  if (flags.i) out.i = true;
  if (flags.u) out.u = true;
  if (flags.s) out.s = true;
  if (flags.sup) out.sup = true;
  else if (flags.sub) out.sub = true;
  if (flags.color !== undefined) out.color = flags.color;
  if (flags.hl !== undefined) out.hl = flags.hl;
  if (flags.size !== undefined) out.size = flags.size;
  if (flags.link !== undefined) out.link = flags.link;
  return out;
}

/** The one paragraph break marker inside a run list before the split. */
const BREAK = '\n';

/**
 * A plain text as runs with any standalone GT split out as a gt run: the letters are escaped for
 * `*` and `[` only, so parseText applies the boundary rule the renderer uses (SPEC 4.2).
 */
function plainRuns(text: string, flags: Flags): Run[] {
  if (flags.link !== undefined) {
    // link text is literal: the parser never flags GT inside a link (text.ts)
    return [{ t: text, ...markFlags(flags) }];
  }
  const escaped = text.replace(/[*[]/g, '\\$&');
  return parseText(escaped).map((run) => {
    const out: Run = { t: run.t, ...markFlags(flags) };
    if (run.gt) out.gt = true;
    return out;
  });
}

function endsWithBreak(out: Run[]): boolean {
  const last = out[out.length - 1];
  return last === undefined || last.t.endsWith(BREAK);
}

function isParagraphBox(node: RunNode, name: string): boolean {
  return PARAGRAPH_ELEMENTS.has(name) || node.classList?.contains(PARA_CLASS) === true;
}

function walk(node: RunNode, flags: Flags, out: Run[]): void {
  if (node.nodeType === TEXT_NODE) {
    // contenteditable writes a non-breaking space where a text node starts or ends in a space,
    // at the run's end and on both sides of the non-editable GT mark (measured: "with " + the
    // mark + "\u00a0now" after typing "with GT now"); the nowrap device (SPEC 4.2) is never the
    // first or the last character of a text node, so only the two edges are turned back
    const value = (node.nodeValue ?? '')
      .replace(/^\u00a0/, ' ')
      .replace(/\u00a0$/, ' ')
      .replace(/\r\n?/g, BREAK);
    if (value !== '') out.push(...plainRuns(value, flags));
    return;
  }
  if (node.nodeType !== ELEMENT_NODE) return;
  const name = node.nodeName.toUpperCase();
  if (name === 'SVG' || name === 'USE') return;
  // the prompt of an empty placeholder is never content (gslides-parity SPEC 5.4)
  const prompt = node.getAttribute?.('data-prompt');
  if (prompt !== null && prompt !== undefined) return;
  if (name === 'BR') {
    out.push({ t: BREAK });
    return;
  }
  if (node.classList?.contains(GT_WORD_CLASS)) {
    const run: Run = { t: 'GT', gt: true, ...markFlags(flags) };
    delete run.link;
    out.push(run);
    return;
  }
  const next: Flags = { ...flags };
  if (name === 'B' || name === 'STRONG') next.b = true;
  /* the marks of SPEC-2 7.2 read back from the elements the renderer and the browser write */
  if (name === 'I' || name === 'EM') next.i = true;
  if (name === 'U') next.u = true;
  if (name === 'S' || name === 'STRIKE' || name === 'DEL') next.s = true;
  if (name === 'SUP') {
    next.sup = true;
    delete next.sub;
  }
  if (name === 'SUB' && !next.sup) next.sub = true;
  const styleAttr = node.getAttribute?.('style') ?? null;
  if (styleAttr !== null && (name === 'SPAN' || name === 'MARK' || name === 'FONT')) {
    const color = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(styleAttr)?.[1];
    const background = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i.exec(styleAttr)?.[1];
    if (color !== undefined) {
      const parsed = colorFromCss(color);
      if (parsed !== null) next.color = parsed;
    }
    if (background !== undefined) {
      const parsed = colorFromCss(background);
      if (parsed !== null) next.hl = parsed;
    }
    /* a run's own size (docs/archive/rounds/POLISH.md 2.3 item 16): the renderer draws it as an inline font size
       on the span, and the walk reads it back so a session keeps it */
    const fontSize = /(?:^|;)\s*font-size\s*:\s*(\d+)px/i.exec(styleAttr)?.[1];
    if (fontSize !== undefined && name === 'SPAN') next.size = Number(fontSize);
  }
  if (name === 'A') {
    const href = node.getAttribute?.('href');
    if (href) next.link = href;
  }
  // a paragraph box starts a new paragraph unless it is the first thing in the run
  const paragraph = isParagraphBox(node, name);
  if (paragraph && out.length > 0 && !endsWithBreak(out)) out.push({ t: BREAK });
  for (const child of Array.from(node.childNodes)) walk(child, next, out);
}

/**
 * The runs of an edited run element: text, `<b>`, `<a href>`, the mark span and, when the pointer
 * is multiline, one `\n` per paragraph break (a `BR`, a `.para` span, a `DIV` the browser made);
 * on a one line pointer every break reads as a space (SPEC 4.2: no line breaks in a Text).
 */
export function runsFromNode(node: RunNode, options: { multiline?: boolean } = {}): Run[] {
  const out: Run[] = [];
  /* the run element is the frame the renderer draws the Text in, never one of its marks: a list's
     key, a figure's label and a quote's note are `<b data-run>` (render lists.ts, figures.ts), and
     reading that tag as bold made a session that changed nothing write a bold mark over the whole
     key when it ended (a double click or, since AMENDMENTS.md A2, a second click, then Escape);
     the marks are the elements inside it */
  if (node.nodeType === ELEMENT_NODE)
    for (const child of Array.from(node.childNodes)) walk(child, {}, out);
  else walk(node, {}, out);
  const merged = mergeRuns(out);
  if (options.multiline === true) return merged;
  return mergeRuns(merged.map((run) => ({ ...run, t: run.t.replace(/[\n\r]+/g, ' ') })));
}

/** The paragraphs of an edited multiline run: the runs split at every `\n`, trailing empty paragraphs dropped. */
export function paragraphsFromNode(node: RunNode): Run[][] {
  const paragraphs: Run[][] = [[]];
  for (const run of runsFromNode(node, { multiline: true })) {
    const parts = run.t.split(BREAK);
    parts.forEach((part, index) => {
      if (index > 0) paragraphs.push([]);
      if (part === '') return;
      const current = paragraphs[paragraphs.length - 1];
      if (current) current.push({ ...run, t: part });
    });
  }
  while (paragraphs.length > 1) {
    const last = paragraphs[paragraphs.length - 1];
    if (last === undefined || last.some((run) => run.t.trim() !== '')) break;
    paragraphs.pop();
  }
  return paragraphs.map((runs) => mergeRuns(runs));
}

/**
 * The canonical markup of an edited run element: what the commit writes (SPEC 4.4). A multiline
 * pointer joins its paragraphs with `\n`, each serialized on its own so a bold run never crosses
 * a paragraph (schema/text.ts canonicalText); a one line pointer is one trimmed paragraph.
 */
export function textFromNode(node: RunNode, options: { multiline?: boolean } = {}): Markup {
  if (options.multiline !== true) return serializeRuns(runsFromNode(node)).trim();
  return paragraphsFromNode(node)
    .map((runs) => serializeRuns(runs).trim())
    .join(BREAK);
}

/**
 * The rewrite rule of a burst boundary (SPEC-2 0.54): the text the editable is rewritten from, or
 * null when it is left alone. `raw` is what the DOM serializes to (`serializeRuns(runsFromNode)`,
 * the paragraphs joined by `\n` on a multiline pointer); the rewrite happens only when that string
 * is not the canonical string of the runs it holds (an escape the browser split, a run the merge
 * would join), and the canonical string keeps the white space at the ends of every paragraph. The
 * trimmed form belongs to the write alone (textFromNode): comparing the DOM with it made every
 * trailing space a difference, so the space a person types before the next word was rewritten
 * away 100 ms after the keystroke, whenever the pause between two words was longer than the
 * burst (build-4/hotfix-4.md cause W3, Kevin's "pressing space isn't working").
 */
export function burstRewrite(raw: Markup): Markup | null {
  const canonical = canonicalText(raw);
  return canonical === raw ? null : canonical;
}

/** The slide field a title or statement pseudo block renders (slide.ts: heading, lead, big). */
function slideTextPath(slide: Slide, blockId: string): string {
  if (slide.kind === 'title') return blockId === 'lead' ? '/lead' : '/heading';
  return '/big';
}

/** True for the text of a title or statement slide, which is a slide field rather than a block. */
export function isSlideField(slide: Slide, blockId: string): boolean {
  return (
    (slide.kind === 'title' && (blockId === 'heading' || blockId === 'lead')) ||
    (slide.kind === 'statement' && blockId === 'big')
  );
}

/** The markup a run currently holds in the document, read at the data-run pointer. */
export function readRunText(slide: Slide, blockId: string, pointer: string): Markup | undefined {
  let value: unknown;
  if (isSlideField(slide, blockId)) {
    value = getAt(slide, slideTextPath(slide, blockId));
  } else {
    const block = blockById(slide, blockId);
    value = block ? getAt(block, `/${pointer}`) : undefined;
  }
  return typeof value === 'string' ? value : undefined;
}

/**
 * The one write a whole text commit is (M3 plan, item 3): `block.set` of the whole markup at the
 * run's pointer, or `slide.set` for the text of a title or statement slide, which is a slide
 * field. Null when the markup equals what the document holds.
 */
export function textCommitMutation(
  slide: Slide,
  blockId: string,
  pointer: string,
  text: Markup,
): Mutation | null {
  const current = readRunText(slide, blockId, pointer);
  if (current === text) return null;
  if (isSlideField(slide, blockId)) {
    return { op: 'slide.set', slideId: slide.id, path: slideTextPath(slide, blockId), value: text };
  }
  return { op: 'block.set', slideId: slide.id, blockId, path: `/${pointer}`, value: text };
}

// ---------------------------------------------------------------------------------------------
// Bursts (gslides-parity SPEC 7.2.15)

/** A surrogate pair is never split by a diff boundary. */
function backOffSurrogate(text: string, at: number): number {
  const code = text.charCodeAt(at - 1);
  return code >= 0xd800 && code <= 0xdbff ? at - 1 : at;
}

/**
 * The changed span between two texts: the common prefix and suffix are kept, so a burst of
 * typing travels as the characters it added or replaced and the version log reads as typing.
 */
export function textDiff(from: string, to: string): { start: number; end: number; text: string } {
  let start = 0;
  const max = Math.min(from.length, to.length);
  while (start < max && from.charCodeAt(start) === to.charCodeAt(start)) start += 1;
  start = backOffSurrogate(from, start);
  let endFrom = from.length;
  let endTo = to.length;
  while (
    endFrom > start &&
    endTo > start &&
    from.charCodeAt(endFrom - 1) === to.charCodeAt(endTo - 1)
  ) {
    endFrom -= 1;
    endTo -= 1;
  }
  if (endFrom < from.length) {
    const adjusted = backOffSurrogate(from, endFrom);
    endTo += endFrom - adjusted;
    endFrom = adjusted;
  }
  return { start, end: endFrom, text: to.slice(start, endTo) };
}

/**
 * One burst of typing as writes (gslides-parity SPEC 7.2.15; SPEC-3 3.1): `text.splice` of the
 * changed plain span at the run's pointer, in plain text offsets with one character per paragraph
 * break, so the admission transforms it against a collaborator's concurrent typing and no
 * character is lost (SPEC-3 3.5). A change of marks alone (the plain text equal, the markup not)
 * is one `text.mark` per segment whose flags changed, in the same plain offsets, so the store
 * resolves the range against the marks it holds and the write is transformed like a splice; it
 * was a `text.replace` of the markup span at raw offsets, which spliced the address of a run the
 * session did not draw into the middle of the stored link when the document and the editable
 * disagreed in their marks (VERIFICATION.md "Product round, pass 1" finding 5). A markup change
 * with no flag behind it (a canonical form the reducer will settle) is the whole value write of
 * 0.4. The text of a title or statement slide is a field and travels as a text run too since the
 * sync round (docs/archive/rounds/SYNC.md 3.4; audit-ordering item 1): `blockId` names the field and `path` is
 * the field's own pointer (`slideFieldPath`, schema mutations.ts), so two people typing into one
 * cover are transformed past each other on both sides instead of the last whole value winning,
 * and the deck's title follows the heading in the reducer instead of riding every burst. Empty
 * when nothing changed.
 */
export function textBurstMutation(
  slide: Slide,
  blockId: string,
  pointer: string,
  from: Markup,
  to: Markup,
): Mutation[] {
  // the base is the markup the session last absorbed from a collaborator when one landed since
  // the last burst (SPEC-3 3.5; `absorbedText` put it into the editable together with the
  // unflushed keystrokes), else the Editor's remembered markup; never the slide prop, which lags
  // a render behind the last burst under load and made a burst resend its own characters. Every
  // burst consumes the marker, one with nothing to send included: a marker that outlived its
  // session became the base of the next session on the same run and sent the whole run back at
  // the old offsets (VERIFICATION.md C3-F8, b7.md FR3.8)
  const key = runKey(slide.id, blockId, pointer);
  const absorbed = takeAbsorbed(key);
  if (from === to) return [];
  // the document holds `to` once this write lands, or holds it already when nothing is sent:
  // the session's next absorb diffs against it (handedText)
  noteHanded(key, to);
  const field = slideFieldOf(slide, blockId);
  if (field === null && blockById(slide, blockId) === undefined) {
    const whole = textCommitMutation(slide, blockId, pointer, to);
    return whole === null ? [] : [whole];
  }
  // a slide field's run is addressed at the field's pointer, a block's at the run's (SYNC.md 3.4)
  const path = field === null ? `/${pointer}` : slideFieldPath(field);
  const base = absorbed ?? from;
  if (base === to) return [];
  const plainFrom = plainOf(base);
  const plainTo = plainOf(to);
  if (plainFrom !== plainTo) {
    const diff = caretPlaced(plainFrom, plainTo, textDiff(plainFrom, plainTo), sessionCaret(key));
    return [
      {
        op: 'text.splice',
        slideId: slide.id,
        blockId,
        path,
        at: diff.start,
        remove: diff.end - diff.start,
        insert: diff.text,
      },
    ];
  }
  const edits = flagDiffs(base, to, [0, plainFrom.length]);
  if (edits.length === 0) {
    const whole = textCommitMutation(slide, blockId, pointer, to);
    return whole === null ? [] : [whole];
  }
  return edits.map((edit) => ({
    op: 'text.mark',
    slideId: slide.id,
    blockId,
    path,
    range: edit.range,
    edit: {
      kind: 'marks',
      ...(edit.set !== undefined ? { set: edit.set } : {}),
      ...(edit.clear !== undefined ? { clear: [...edit.clear] } : {}),
    },
  }));
}

// ---------------------------------------------------------------------------------------------
// A collaborator's change to the run being edited (gslides-parity SPEC-3 3.5, 3.6, 16.3)

/** The window event the edit route fires when a collaborator's op changed a Text (the detail is `TextChangedDetail`). */
export const TEXT_CHANGED_EVENT = 'turboslide:text-changed';

export type TextChangedDetail = {
  slideId: string;
  blockId: string;
  /** the run pointer without its leading slash (`text`, `items/2/text`) */
  pointer: string;
  /** the markup the document holds now */
  text: Markup;
  /**
   * The remote splices of this run in this tab's frame, in plain text offsets, when the route
   * knows them (the controller's announce of another person's entry); absent for a re-send
   */
  splices?: ReadonlyArray<TextSplice>;
};

/** One plain text splice of a run: `remove` characters at `at` replaced by `insert`. */
export type TextSplice = { at: number; remove: number; insert: string };

/** The key of one run across the session and the burst: slide, block and pointer. */
export function runKey(slideId: string, blockId: string, pointer: string): string {
  return `${slideId}:${blockId}/${pointer}`;
}

/**
 * Whether a mousedown should keep the caret in the run being edited (SPEC 6.4: double click to
 * edit; VERIFICATION-3 finding 45). The first click of a double click makes a run editable and
 * removes its prompt, so an empty placeholder collapses to the caret; the second click of the
 * double then lands beside the run and its native focus shift would blur and end the session the
 * first click just opened. When a session is still live (`ended` false) and a repeat click
 * (`detail` two or more) lands outside the editable, the default is prevented so the focus stays.
 * A single click, a click inside the run (where the browser's own word selection belongs) and a
 * session that has already ended are left alone.
 */
export function keepsCaretOnRepeatClick(input: {
  ended: boolean;
  detail: number;
  insideEditable: boolean;
}): boolean {
  return !input.ended && input.detail >= 2 && !input.insideEditable;
}

/** What a press on the stage does to a session that holds the focus, by where the press lands. */
export type SessionPressVerdict = 'caret' | 'keep' | 'end' | 'end-and-select';

/**
 * The verdict for a press on the stage while a session holds the focus (pure; the Editor's pointer
 * handlers read the target). Inside the run the press is the browser's and places the caret. On
 * the edited block outside its run (its padding) the session stays: the blur the press causes
 * lands on an element the run sits in and the focus comes back (onBlur's park-and-refocus). On
 * another object the session ends first and the press runs as that object's selection press, so
 * a plain click selects it and a Shift or Cmd click adds it to the edited block, as in Google
 * Slides (focus verification finding F5: the stage root is focusable and holds the run, so the
 * park rule alone kept the session alive on every press on the sheet). Anywhere else on the
 * stage the session ends and the edited block stays selected, as the blur ended it before the
 * park rule (2b12e31).
 */
export function sessionPressVerdict(input: {
  insideRun: boolean;
  under: string | null;
  blockId: string;
  /** the press landed on another run of the edited block (another cell of the table): the session ends and the press opens that cell (docs/archive/rounds/POLISH.md 2.2 item 4) */
  otherRun?: boolean;
}): SessionPressVerdict {
  if (input.insideRun) return 'caret';
  if (input.under === input.blockId) return input.otherRun === true ? 'end-and-select' : 'keep';
  return input.under === null ? 'end' : 'end-and-select';
}

/**
 * What a click on an object does when no session holds its run (AMENDMENTS.md A1, the click model
 * of the canvas): `select` selects it and arms the move (rules 1 and 2), `text` opens the text
 * session with the caret at the click (rule 3), `word` leaves a double click inside an open
 * session to the browser's word selection (rule 3), `crop` opens crop on a picture, `member`
 * selects a group's member, `none` does nothing more than the click already did.
 */
export type ClickEntry = 'select' | 'text' | 'word' | 'crop' | 'member' | 'none';

/** What the Editor's pointer and double click handlers read about the object under the click. */
export type ClickEntryInput = {
  /** 1 for a click, 2 for the double click event */
  clicks: 1 | 2;
  /** a session is open on this object */
  editing: boolean;
  /** the object's kind, as the Editor tells a picture and a line from the rest */
  kind: 'picture' | 'line' | 'text' | 'shape' | 'other';
  /** the object belongs to a group that has not been entered */
  groupMember: boolean;
  /** the object renders a text run a session can open */
  hasRun: boolean;
};

/**
 * The click model of the canvas for every object kind, text boxes and the title, subtitle and body
 * placeholders included (docs/gslides-parity/focus/AMENDMENTS.md A1, binding above FOCUS.md 2.3
 * and gslides-parity SPEC 10.2's single click caret; Kevin: "when you click and drag in the
 * selection area, it should drag, and double clicking is what goes inside"). One click selects
 * and never opens a session or places a caret, whatever the object holds, so the press that
 * follows it drags the object from anywhere inside its area (rule 2, the move gesture's). The
 * double click is the entry: inside an open session it is the browser's word selection; on a
 * group's member it selects the member; on a picture it opens crop; on a text object or a shape
 * with text it opens the session with the caret at the double click; a line and an object without
 * a run take nothing. The verifier's F5-standing and F4 saw the single click session from both
 * sides: a Shift click at a second box's centre moved the session instead of adding the box, and
 * a caret was the common state of every right click. A second click on the one selected object
 * (AMENDMENTS.md A2) is not a first click: where this function answers `text` for the double
 * click, the release of that click opens the text at its point (Selection objectPressPlan `open`).
 */
export function clickEntry(input: ClickEntryInput): ClickEntry {
  if (input.clicks === 1) return 'select';
  if (input.editing) return 'word';
  if (input.groupMember) return 'member';
  if (input.kind === 'picture') return 'crop';
  if (input.kind === 'line') return 'none';
  return input.hasRun ? 'text' : 'none';
}

/**
 * How a session is entered (A1 rules 3 and 4, AMENDMENTS.md A2): the double click, the second
 * click on the selected object, a printable key, Enter.
 */
export type SessionEntry = 'double-click' | 'second-click' | 'typing' | 'enter';

/**
 * Where the caret lands for each entry (A1 rules 3 and 4, A2): the double click's point and the
 * second click's release point, so the caret sits where the seller pointed; everything selected
 * for a printable key, so the first character replaces the text as in Google Slides; the end for
 * Enter. A click with no point on the run (the padding of the box, a synthetic entry) lands at
 * the end.
 */
export function entryCaret(
  entry: SessionEntry,
  point: { x: number; y: number } | null,
): CaretPlacement {
  if (entry === 'typing') return 'all';
  if ((entry === 'double-click' || entry === 'second-click') && point !== null) return point;
  return 'end';
}

/** The right click target inside a session, by what the caret holds. */
export type SessionContextTarget = 'textSelection' | 'tableCell' | 'object';

/**
 * A right click inside the run being edited (focus verification finding F4): selected text keeps
 * the session and opens the Text menu; a collapsed caret ends the session and opens the edited
 * object's own menu on the block (a table cell's run the Table menu on its cell), so Cut, Copy,
 * Paste and the object rows show as Google Slides shows them on a caret and every row runs as it
 * does from the frame edge. The session ends because its rows are block writes: block.duplicate
 * and its kin run through the store action and come back over the watch channel, which the
 * editor adopts only once no session is open, so a row picked over a parked session landed at
 * the next Escape (measured on 4362). Nothing falls through to the browser's menu.
 */
export function sessionContextTarget(input: {
  selected: boolean;
  cell: boolean;
}): SessionContextTarget {
  if (input.selected) return 'textSelection';
  return input.cell ? 'tableCell' : 'object';
}

/**
 * The chrome surfaces a focus move into keeps the session alive on (docs/FOCUS.md section 5 rank
 * 10): the toolbar and its tails, an anchored plate (the swatches, the align list), the layout
 * plate, the right click menu, and since the return round the menu bar and every menu plate
 * (`.ts-menubar`, `.ts-menu`). A button in one of them takes the focus on its mousedown before
 * its click runs; today that blur ended the session, the Editor dropped the caret facts, and the
 * shell's `text.style` fell back to the whole text ("[Renewal terms apply]{i}", audit-text row
 * 28). Parked, the session keeps its range and the Italic marks the word. A field anywhere (the
 * font size box, a dialog's input) still ends the session. The menu bar parked no session in the
 * focus round, so a Format > Text row on a selected word marked the whole box (docs/archive/rounds/RETURN.md 2.14
 * item 2; audit-formatting rows 20, 29, 31: "[Onboarding plan for Acme in three phases]{sup}" for
 * a double clicked "Acme"); the rule the toolbar had reaches the menus, so the Format rows act on
 * the parked range like the buttons and the chords, and the Align and spacing lists of the tails
 * (a `Menu` plate, not a `.ts-plate-anchored`) park the session instead of ending it, which is
 * what let the table tail's Align list open on a cell (RETURN.md 2.4 fix 3). A row that arms a
 * draw tool (Insert > Text box) still finds the stage free: the press that places the box lands
 * outside every transient surface and ends the parked session in its capture phase (onDocPointerDown).
 */
export const CHROME_TRANSIENT_SELECTOR =
  '[role="toolbar"], .ts-tb-tail, .ts-plate-anchored, .ts-layout-plate, .ts-context-menu, .ts-menubar, .ts-menus-key, .ts-menu';

/**
 * A chrome field that acts on the session's range and hands the focus back when it is done (the
 * toolbar's size field: docs/archive/rounds/POLISH.md 2.3 item 16): the session parks while it holds the focus
 * instead of ending, so the typed value lands on the selected run as a mark, and the run takes
 * the focus and its range back when the field blurs (Enter or Escape). Marked by the field itself.
 */
export const SESSION_PARK_ATTRIBUTE = 'data-session-park';
const SESSION_PARK_SELECTOR = `[${SESSION_PARK_ATTRIBUTE}]`;

/** True for a field that parks the session while it holds the focus (`SESSION_PARK_ATTRIBUTE`). */
export function isParkingField(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(SESSION_PARK_SELECTOR) !== null;
}

/** What a blur does to the session: end it, park it, or park it and take the focus back on the next tick. */
export type BlurVerdict = 'end' | 'park' | 'park-and-refocus';

/**
 * The verdict for a focus move (pure; `blurVerdictOf` reads the DOM): a field ends the session
 * wherever it sits; a button of the toolbar or a plate parks it and the run takes the focus back
 * once the button's click has run, so the next keystroke lands in the text as it does in Google
 * Slides; any other element of a transient surface (a menu row, the menu container) parks it and
 * leaves the focus there for the keyboard's menu walk; everything else ends it.
 */
export function blurVerdict(input: {
  field: boolean;
  transient: boolean;
  button: boolean;
}): BlurVerdict {
  if (input.field || !input.transient) return 'end';
  return input.button ? 'park-and-refocus' : 'park';
}

/**
 * True for an element the browser's own editing keys belong to (the chrome's fields), the shared
 * dropdown's trigger among them (`role="combobox"`, DROPDOWNS.md 3.12).
 */
function isFieldElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const name = target.tagName;
  return (
    name === 'INPUT' ||
    name === 'TEXTAREA' ||
    name === 'SELECT' ||
    target.getAttribute('role') === 'combobox' ||
    target.isContentEditable
  );
}

/** True for an element inside one of the transient chrome surfaces. */
function isTransientTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(CHROME_TRANSIENT_SELECTOR) !== null;
}

/** The menus among the transient surfaces: their rows keep the focus for the keyboard's walk, so a row that is a button parks without the refocus. */
const MENU_SELECTOR = '[role="menu"], [role="menubar"], .ts-context-menu, .ts-menu-root';

/**
 * A chrome plate or menu that is open: while one is, a parked session leaves the focus with it. A
 * closed menu's exit copy (packages/chrome/src/Layer.ts) keeps the menu's classes and is not open.
 */
const OPEN_PLATE_SELECTOR = `.ts-menu${NOT_EXIT_COPY}, .ts-plate-anchored, .ts-context-menu${NOT_EXIT_COPY}, .ts-layout-plate`;

/** True while a chrome plate or menu is open in the document (`OPEN_PLATE_SELECTOR`). */
export function chromePlateOpen(root: ParentNode = document): boolean {
  return root.querySelector(OPEN_PLATE_SELECTOR) !== null;
}

/** The verdict for the element a blur handed the focus to. */
export function blurVerdictOf(to: EventTarget | null): BlurVerdict {
  if (!(to instanceof Element)) return 'end';
  if (isParkingField(to)) return 'park';
  return blurVerdict({
    field: isFieldElement(to),
    transient: isTransientTarget(to),
    button:
      (to.tagName === 'BUTTON' || to.getAttribute('role') === 'button') &&
      to.closest(MENU_SELECTOR) === null,
  });
}

/* the markup a session absorbed from a collaborator since its last burst, per run; the next burst
   diffs against it (textBurstMutation) and clears it. The marker lives as long as the session
   that noted it: the Editor forgets it when a session opens on the run and again when one ends
   (startEdit, endEdit), so a change absorbed after a session's last burst is never the base of a
   later session (VERIFICATION.md C3-F8) */
const absorbedBases = new Map<string, Markup>();

export function noteAbsorbed(key: string, text: Markup): void {
  absorbedBases.set(key, text);
}

export function takeAbsorbed(key: string): Markup | undefined {
  const text = absorbedBases.get(key);
  if (text !== undefined) absorbedBases.delete(key);
  return text;
}

/* the markup the document holds for a run as far as its session knows, per run. Every write of
   the run passes through textBurstMutation (a burst, the Editor's re-send of the editable after a
   refusal or a collaborator's change, the final write) and notes the text it hands the document;
   the session notes what it absorbs from a collaborator. The session's absorb diffs against this
   record and not against its own last burst: the Editor's re-send (text-fit.ts sessionReconcile
   'resend') writes the unflushed keystrokes past the burst timer, so the last burst fell behind
   the document by those keystrokes and the next absorb read them as the collaborator's change,
   moved the caret by their count plus the remote insert and landed them a second time
   (VERIFICATION.md C3S-F12, seam.md SEAM2-F1: 98 A's, "Ever", 7 A's for 100 typed at the start).
   Forgotten with the marker when a session opens or ends on the run (forgetAbsorbed) */
const handedTexts = new Map<string, Markup>();

/** Notes the markup the document holds for a run, as its session knows it. */
export function noteHanded(key: string, text: Markup): void {
  handedTexts.set(key, text);
}

/** The markup last handed to the document for a run, or undefined outside a session. */
export function handedText(key: string): Markup | undefined {
  return handedTexts.get(key);
}

/** Drops the marker and the handed record of a run without reading them: a session opened or ended on the run. */
export function forgetAbsorbed(key: string): void {
  absorbedBases.delete(key);
  handedTexts.delete(key);
  sessionCarets.delete(key);
}

/* the collapsed caret of the session open on a run, per run, read when a write of the run diffs
   the editable (realtime.title.two-typers). A typed insertion ends at the caret, so the caret
   tells where the insertion is when the diff could read it at several points: A typed " ta1" at
   the end of a title while B's " t" landed there and the session kept A's keys before it; the
   diff of "title t" to "title ta1 t" reads "a1 t" after B's " t", which stitched A's word to B's
   " t" and let B's next "b1" land inside it (" ta1" lost). A reader and not a value, so every
   write reads the caret of the moment: the session's burst, its final write and the Editor's
   re-send after a collaborator's change (text-fit.ts sessionReconcile 'resend'). The reader
   answers in the plain offsets of the text a write sends (textFromNode, ends trimmed), or null
   for a range. Forgotten with the session (forgetAbsorbed) */
const sessionCarets = new Map<string, () => number | null>();

/** Notes the reader of the caret of the session open on a run, or forgets it. */
export function noteSessionCaret(key: string, read: (() => number | null) | null): void {
  if (read === null) sessionCarets.delete(key);
  else sessionCarets.set(key, read);
}

function sessionCaret(key: string): number | undefined {
  return sessionCarets.get(key)?.() ?? undefined;
}

/* the sessions holding keystrokes their burst timer has not written yet (TEXT_BURST_MS), each with
   the flush that writes them now. A session joins on a keystroke and leaves when its burst is
   written or it ends. The page reads the count for its leave warning and flushes them before it
   stops the room on `pagehide` and when the tab is hidden (EditorRoot), so a leave inside the
   100 ms after the last keystroke drops nothing */
const heldBurstFlushes = new Set<() => void>();

/** How many sessions hold typed keys their burst has not written yet. */
export function heldBursts(): number {
  return heldBurstFlushes.size;
}

/** Writes every held burst now, through each session's own burst write (onBurst). */
export function flushHeldBursts(): void {
  for (const flush of [...heldBurstFlushes]) flush();
}

/**
 * An offset of an editable's text with the white space at the paragraph ends kept (`raw`, the
 * burst's raw form) carried into the same text with those ends trimmed (`trimmed`, what a write
 * sends: textFromNode): paragraph by paragraph, less the white space trimmed at its start, never
 * past its trimmed end. Both are plain texts with one `\n` per paragraph break. A caret after a
 * space typed at a paragraph's end reads that paragraph's trimmed end, the end of the letters
 * before the space.
 */
export function trimmedOffset(raw: string, trimmed: string, offset: number): number {
  if (raw === trimmed) return Math.min(Math.max(0, offset), trimmed.length);
  const rawParagraphs = raw.split('\n');
  const trimmedParagraphs = trimmed.split('\n');
  if (rawParagraphs.length !== trimmedParagraphs.length)
    return Math.min(Math.max(0, offset), trimmed.length);
  let rawStart = 0;
  let trimmedStart = 0;
  for (let index = 0; index < rawParagraphs.length; index += 1) {
    const rawParagraph = rawParagraphs[index]!;
    const trimmedParagraph = trimmedParagraphs[index]!;
    const rawEnd = rawStart + rawParagraph.length;
    if (offset <= rawEnd || index === rawParagraphs.length - 1) {
      const lead =
        trimmedParagraph === '' ? 0 : Math.max(0, rawParagraph.indexOf(trimmedParagraph));
      const inside = Math.min(Math.max(0, offset - rawStart - lead), trimmedParagraph.length);
      return trimmedStart + inside;
    }
    rawStart = rawEnd + 1;
    trimmedStart += trimmedParagraph.length + 1;
  }
  return trimmed.length;
}

/**
 * The white space a person typed at the end of a paragraph that the editable holds and its text
 * does not (`raw` against `trimmed`, as trimmedOffset reads them), when the collapsed caret sits
 * right after it: the space before the next word, which no write carries until a letter follows
 * it (textFromNode trims it). Empty for any other caret.
 */
export function pendingWhitespace(raw: string, trimmed: string, caret: number): string {
  if (raw === trimmed || caret <= 0 || caret > raw.length) return '';
  const end = raw.indexOf('\n', caret);
  if ((end === -1 ? raw.length : end) !== caret) return '';
  const index = raw.slice(0, caret).split('\n').length - 1;
  const rawParagraph = raw.split('\n')[index];
  const trimmedParagraph = trimmed.split('\n')[index];
  if (rawParagraph === undefined || trimmedParagraph === undefined) return '';
  /* the trimmed paragraph keeps no white space at its end (a mark around the space keeps it in
     the text, and then nothing is pending) */
  if (trimmedParagraph.trimEnd() !== trimmedParagraph) return '';
  return rawParagraph.slice(rawParagraph.trimEnd().length);
}

/**
 * The editable after a collaborator's change, as the session takes it (absorbRemote): the
 * editable's text (`trimmed`, what a write would send) with the white space typed before the
 * caret at its paragraph's end put back as an unflushed keystroke of its own, absorbed against the
 * document's text by absorbedText; the selection is the editable's (`raw` offsets). Before this
 * the absorb read the trimmed text alone and the space a person had just typed before the next
 * word was gone when the editable was written again: two people typing at one point of a text box
 * joined each person's two words ("ta1ua1 tb1ub1", VERIFICATION.md "Realtime round, pass 3"
 * finding 3).
 */
export function absorbedSession(input: {
  base: Markup;
  raw: Markup;
  trimmed: Markup;
  remote: Markup;
  selection: [number, number] | null;
  splices?: ReadonlyArray<TextSplice>;
}): { text: Markup; selection: [number, number] | null } {
  const { base, raw, trimmed, remote, selection, splices } = input;
  const rawPlain = plainOf(raw);
  const trimmedPlain = plainOf(trimmed);
  const caret = selection !== null && selection[0] === selection[1] ? selection[0] : null;
  const pending = caret === null ? '' : pendingWhitespace(rawPlain, trimmedPlain, caret);
  if (pending !== '' && caret !== null) {
    const at = trimmedOffset(rawPlain, trimmedPlain, caret);
    let dom: Markup;
    try {
      dom = spliceText(trimmed, at, 0, pending);
    } catch {
      dom = trimmed;
    }
    const end = dom === trimmed ? at : at + pending.length;
    return absorbedText(base, dom, remote, [end, end], splices);
  }
  const mapped: [number, number] | null =
    selection === null
      ? null
      : [
          trimmedOffset(rawPlain, trimmedPlain, selection[0]),
          trimmedOffset(rawPlain, trimmedPlain, selection[1]),
        ];
  return absorbedText(base, trimmed, remote, mapped, splices);
}

/**
 * A pure insertion the diff found, moved to end at the caret when the text it inserts there
 * gives the same result: textDiff keeps the longest common prefix, so an insertion that begins
 * with the characters after it, or ends with the ones before it, reads at several points and the
 * diff takes the last. Any other change, or a caret no such insertion ends at, keeps the diff.
 */
export function caretPlaced(
  from: string,
  to: string,
  diff: { start: number; end: number; text: string },
  caret: number | undefined,
): { start: number; end: number; text: string } {
  if (caret === undefined || diff.end !== diff.start || diff.text === '') return diff;
  const at = caret - diff.text.length;
  if (at === diff.start || at < 0 || at > from.length) return diff;
  const text = to.slice(at, caret);
  if (from.slice(0, at) + text + from.slice(at) !== to) return diff;
  return { start: at, end: at, text };
}

/** Tells every open inline session that a Text changed under it. */
export function announceTextChanged(detail: TextChangedDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<TextChangedDetail>(TEXT_CHANGED_EVENT, { detail }));
}

/**
 * The remote change as one splice of the base (`start`, `end`, the inserted `text`), when the
 * route named exactly one splice of the run and it turns the base into the document's text;
 * null otherwise, and the caller diffs the two texts.
 */
function knownChange(
  base: string,
  remote: string,
  splices: ReadonlyArray<TextSplice> | undefined,
): { start: number; end: number; text: string } | null {
  if (splices === undefined || splices.length !== 1) return null;
  const { at, remove, insert } = splices[0]!;
  if (at < 0 || remove < 0 || at + remove > base.length) return null;
  if (base.slice(0, at) + insert + base.slice(at + remove) !== remote) return null;
  return { start: at, end: at + remove, text: insert };
}

/**
 * The editable after a collaborator's change (SPEC-3 3.5): the document's new markup with this
 * person's unflushed keystrokes re-applied at their shifted offset, and the caret moved by the
 * remote splice when it landed before the caret. Pure: `base` is the markup the session and
 * the document last agreed on (handedText: the last burst, the Editor's re-send or the last
 * absorb), `dom` what the editable holds now, `remote` the document's markup now.
 */
export function absorbedText(
  base: Markup,
  dom: Markup,
  remote: Markup,
  selection: [number, number] | null,
  splices?: ReadonlyArray<TextSplice>,
): { text: Markup; selection: [number, number] | null } {
  const plainBase = plainOf(base);
  const plainDom = plainOf(dom);
  /* the unflushed keystrokes end at a collapsed caret: the diff alone reads an insertion that
     begins with the characters after it at its last possible point (A's " t" typed before B's
     " tb" reads as " t" between B's " t" and B's "b") */
  const local = caretPlaced(
    plainBase,
    plainDom,
    textDiff(plainBase, plainDom),
    selection !== null && selection[0] === selection[1] ? selection[0] : undefined,
  );
  /* the remote change: the route's one splice when it turns the base into the document's text,
     so its point is where the room placed it; else the diff of the two texts */
  const known = knownChange(plainBase, plainOf(remote), splices);
  const change = known ?? textDiff(plainBase, plainOf(remote));
  const delta = change.text.length - (change.end - change.start);
  const shift = (offset: number): number =>
    change.start <= offset ? Math.max(change.start, offset + delta) : offset;
  const untouched = local.text === '' && local.end === local.start;
  /* the point of a pure insertion is certain when the route named it, or when its text does not
     end with the character before it. textDiff keeps the longest common prefix, so an insertion
     that ends with that character reads the same one character earlier, and the change may have
     landed before this person's own handed text rather than after it: B handed " t", A's " t"
     landed before it, and the diff of "title t" to "title t t" is " t" at the end of B's " t"
     (the realtime round's fix round 2: realtime.title.two-typers lost " ta1" when B's caret and
     its "b" stayed at 16, inside A's word, and B's "b1" landed there). The two rules below that
     keep a caret or keystrokes before an insertion at their point take only an insertion whose
     point is certain; any other insertion moves them past it */
  const pinned =
    known !== null ||
    !(
      change.text !== '' &&
      change.end === change.start &&
      change.start > 0 &&
      change.text.charCodeAt(change.text.length - 1) === plainBase.charCodeAt(change.start - 1)
    );
  /* unflushed keystrokes that begin exactly where another person's pure insertion landed stay
     before it, and the caret with them (the realtime round's fix round 2, build/r1.md R1-R2h; the
     row realtime.title.two-typers). The room keeps the later arrival to the right of the text a
     person continues (the run rule, channel.ts `runTieSide`, and the collapsed caret's rule
     below), so the keystrokes finish their own word instead of landing after the other person's
     word: A's " ta" was handed, A's "3" still in the editable when B's " tb" landed at its end, and
     the "3" moved past " tb" and cut A's word (" ta tb3") */
  const keepsBefore =
    pinned &&
    local.text !== '' &&
    local.end === local.start &&
    change.text !== '' &&
    change.end === change.start &&
    local.start === change.start;
  /* the end of an unflushed delete or replace that sits exactly where another person's change
     begins stays before that change (hardening HR-RC#3, RELIABILITY-4): the other person typed
     after the letters this person removed, so their word is not this person's to remove. Before
     this the end moved past the insertion and a Backspace typed just before another person's
     word took the word with it: absorbedSession of "Realtime title tqx" with "x" deleted and
     " tb1" landing at 18 read "Realtime title tq" (the two typers verifier, F2; two of six
     two-browser attempts lost a word) */
  const keepsEnd = !keepsBefore && local.end > local.start && local.end === change.start;
  const shiftEnd = (offset: number): number =>
    keepsEnd && offset === local.end ? offset : shift(offset);
  const at = keepsBefore ? change.start : shift(local.start);
  const remove = keepsBefore
    ? 0
    : Math.min(Math.max(at, shiftEnd(local.end)) - at, plainLength(remote) - at);
  let text = remote;
  let applied = false;
  if (!untouched) {
    try {
      text = spliceText(remote, at, remove, local.text);
      applied = true;
    } catch {
      text = remote;
    }
  }
  /* a plain offset of the editable carried into the absorbed text. Before the unflushed
     keystrokes it is an offset of the base and moves with the remote change; inside them it
     follows their landing point; after them it is an offset of the base past the local span, moved
     with the remote change and then past the keystrokes as they landed. The editable's offsets
     were shifted as if they were the base's, so a caret after this person's keystrokes moved by
     the remote delta whenever the collaborator's change began between the two (four characters
     typed at 6 of the base, two landing at 8: the caret restored at 12 for 10) */
  const inserted = applied ? local.text.length : 0;
  /* a collapsed caret exactly where another person's insertion landed stays before it (the
     realtime round, build/r2.md R2-R10; the row realtime.caret.offset-after-merge): the later
     arrival is placed to the right of this person's text by the room, and the room client keeps
     a remote caret still for the same case (`shiftPoint`), so the owner reads the other's word
     appear after the caret, as Google draws it. Before this the caret was shifted like an offset
     past the change (A's caret at 20 read 26 once B's " bravo" landed at 20) */
  const collapsed = selection !== null && selection[0] === selection[1];
  const staysBefore = (offset: number): boolean =>
    pinned && collapsed && untouched && offset === change.start && change.end === change.start;
  const carry = (offset: number): number => {
    if (staysBefore(offset)) return offset;
    /* the keystrokes kept before the insertion: an offset up to their end stands, one past them
       is a base offset after the insertion and moves with it */
    if (keepsBefore && applied) return offset <= local.start + inserted ? offset : offset + delta;
    if (offset <= local.start) return shift(offset);
    if (offset < local.start + local.text.length) {
      return at + Math.min(offset - local.start, inserted);
    }
    const shifted = shiftEnd(offset - local.text.length + (local.end - local.start));
    return applied ? at + inserted + Math.max(0, shifted - (at + remove)) : shifted;
  };
  const length = plainLength(text);
  const clamp = (offset: number): number => Math.min(length, Math.max(0, carry(offset)));
  return {
    text,
    selection: selection === null ? null : [clamp(selection[0]), clamp(selection[1])],
  };
}

// ---------------------------------------------------------------------------------------------
// Table cells and list items (gslides-parity SPEC 7.3, 7.4)

/**
 * The cell Tab or Shift Tab moves to from a cell pointer: the next cell in reading order, `append`
 * past the last cell (the Editor adds a row), null before the first cell or off a table.
 */
export function nextCellPointer(
  block: TableBlock,
  pointer: string,
  delta: 1 | -1,
): { pointer: string } | 'append' | null {
  const cell = cellPointer(pointer);
  if (cell === null) return null;
  const columns = block.columns.length;
  const flat = cell.row * columns + cell.col + delta;
  if (flat < 0) return null;
  if (flat >= block.rows.length * columns) return 'append';
  return { pointer: `rows/${Math.floor(flat / columns)}/cells/${flat % columns}` };
}

/**
 * The `block.set /rows` that appends an empty row to a table, the pointer of its first cell, and
 * the `pos.h` write that grows the box by the row (table-fit.ts `tableRowsAddedMutation`; null
 * on a table with no box), to travel in the same commit so the ring meets the last rule
 * (VERIFICATION.md "Objects round, pass 1" finding 1; build/b2.md fix round).
 */
export function tableRowAppendMutation(
  slide: Slide,
  block: TableBlock & { pos?: { h: number } },
): { mutation: Mutation; pointer: string; grow: Mutation | null } {
  const rows = [...block.rows, { cells: block.columns.map(() => '') }];
  return {
    mutation: { op: 'block.set', slideId: slide.id, blockId: block.id, path: '/rows', value: rows },
    pointer: `rows/${rows.length - 1}/cells/0`,
    grow: tableRowsAddedMutation(slide.id, block, rows),
  };
}

/**
 * Enter at the end of a list item (gslides-parity SPEC 7.4): the `block.set /items` that appends an
 * empty item after the one being edited on a plain, rows or refs block, and the pointer of the run
 * to edit next. Null for any other block or pointer.
 */
export function listAppendMutation(
  slide: Slide,
  block: Block,
  pointer: string,
): { mutation: Mutation; pointer: string } | null {
  const item = listItemPointer(pointer);
  if (item === null) return null;
  const at = item.index + 1;
  const set = (items: unknown[], next: string): { mutation: Mutation; pointer: string } => ({
    mutation: {
      op: 'block.set',
      slideId: slide.id,
      blockId: block.id,
      path: '/items',
      value: items,
    },
    pointer: next,
  });
  switch (block.type) {
    case 'plain': {
      const items = [...block.items];
      items.splice(at, 0, { text: '' });
      return set(items, `items/${at}/text`);
    }
    case 'rows': {
      const items = [...block.items];
      items.splice(at, 0, { key: '', value: '' });
      return set(items, `items/${at}/${item.field === 'value' ? 'value' : 'key'}`);
    }
    case 'refs': {
      const items = [...block.items];
      items.splice(at, 0, '');
      return set(items, `items/${at}`);
    }
    default:
      return null;
  }
}

/**
 * Backspace on an empty list item (gslides-parity SPEC 7.4): the `block.set /items` that removes
 * it, and the pointer of the item before it to edit next (null when it was the first). Null for a
 * block with one item, so a list never empties from the keyboard.
 */
export function listRemoveMutation(
  slide: Slide,
  block: Block,
  pointer: string,
): { mutation: Mutation; pointer: string | null } | null {
  const item = listItemPointer(pointer);
  if (item === null) return null;
  if (block.type !== 'plain' && block.type !== 'rows' && block.type !== 'refs') return null;
  if (block.items.length <= 1) return null;
  const items = [...block.items] as unknown[];
  items.splice(item.index, 1);
  const previous = item.index - 1;
  const field = block.type === 'plain' ? '/text' : block.type === 'rows' ? '/value' : '';
  return {
    mutation: {
      op: 'block.set',
      slideId: slide.id,
      blockId: block.id,
      path: '/items',
      value: items,
    },
    pointer: previous < 0 ? null : `items/${previous}${field}`,
  };
}

// ---------------------------------------------------------------------------------------------
// The at-once mark (SPEC 6.4: a typed standalone GT renders as the mark at once)

const WORD_CHARACTER = /[A-Za-z0-9_\-./]/;

function isBoundary(text: string, index: number): boolean {
  if (index < 0 || index >= text.length) return true;
  return !WORD_CHARACTER.test(text.charAt(index));
}

function markSpan(): HTMLElement | null {
  const template = document.createElement('template');
  template.innerHTML = GT_WORD_HTML;
  const mark = template.content.firstElementChild;
  if (!(mark instanceof HTMLElement)) return null;
  // the mark moves as one character
  mark.contentEditable = 'false';
  return mark;
}

/**
 * Replaces every standalone `GT` in the text nodes under `root` with the mark span, except one the
 * caret still touches (the reader may be typing `GTX`), and puts the caret back where it was.
 * Text inside a link or an existing mark is left alone.
 */
export function markGtInEditable(root: HTMLElement): void {
  const selection = window.getSelection();
  const caret =
    selection && selection.rangeCount > 0 && selection.isCollapsed ? selection.getRangeAt(0) : null;
  const texts: globalThis.Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest(`.${GT_WORD_CLASS}, a`)) continue;
    texts.push(node as globalThis.Text);
  }
  for (const node of texts) {
    const value = node.nodeValue ?? '';
    let at = value.indexOf('GT');
    while (at >= 0) {
      const standalone = isBoundary(value, at - 1) && isBoundary(value, at + 2);
      const caretTouches =
        caret !== null &&
        caret.startContainer === node &&
        caret.startOffset >= at &&
        caret.startOffset <= at + 2;
      if (standalone && !caretTouches) {
        const mark = markSpan();
        if (!mark) return;
        const caretInTail =
          caret !== null && caret.startContainer === node && caret.startOffset > at + 2
            ? caret.startOffset - (at + 2)
            : null;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 2);
        range.deleteContents();
        range.insertNode(mark);
        if (caretInTail !== null && selection) {
          const tail = mark.nextSibling;
          if (tail && tail.nodeType === TEXT_NODE) {
            const restored = document.createRange();
            restored.setStart(tail, Math.min(caretInTail, tail.nodeValue?.length ?? 0));
            restored.collapse(true);
            selection.removeAllRanges();
            selection.addRange(restored);
          }
        }
        // the node list changed under us: start over, one standalone GT fewer
        markGtInEditable(root);
        return;
      }
      at = value.indexOf('GT', at + 2);
    }
  }
}

/** Inserts the mark span at the caret inside `root` and moves the caret after it. */
export function insertGtMark(root: HTMLElement): void {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer)) return;
  const mark = markSpan();
  if (!mark) return;
  range.deleteContents();
  range.insertNode(mark);
  const after = document.createRange();
  after.setStartAfter(mark);
  after.collapse(true);
  selection.removeAllRanges();
  selection.addRange(after);
}

/** The link around the caret inside `root`, or null. */
function linkAtCaret(root: HTMLElement): HTMLAnchorElement | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const node = selection.getRangeAt(0).startContainer;
  const el = node instanceof Element ? node : node.parentElement;
  const link = el?.closest('a') ?? null;
  return link && root.contains(link) ? link : null;
}

// ---------------------------------------------------------------------------------------------
// Plain text offsets (SPEC-2 0.54): the selection recorded before a rewrite and restored after

type Segment = { node: Node; start: number; length: number; kind: 'text' | 'gt' | 'break' };

/**
 * The plain text of an editable as segments: text nodes (their length), the GT mark (two
 * characters, one atom) and paragraph breaks (a BR, or the seam between two paragraph boxes, one
 * character each on a multiline pointer; a space elsewhere), with the plain offset each starts at.
 * The count matches `runsFromNode`, so an offset maps to the same character in the Text.
 */
function segmentsOf(root: HTMLElement, multiline: boolean): Segment[] {
  const out: Segment[] = [];
  let offset = 0;
  const push = (node: Node, length: number, kind: Segment['kind']) => {
    out.push({ node, start: offset, length, kind });
    offset += length;
  };
  const visit = (node: Node) => {
    if (node.nodeType === TEXT_NODE) {
      const value = node.nodeValue ?? '';
      if (value !== '') push(node, value.length, 'text');
      return;
    }
    if (node.nodeType !== ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const name = el.nodeName.toUpperCase();
    if (name === 'SVG' || name === 'USE') return;
    if (el.hasAttribute('data-prompt')) return;
    if (name === 'BR') {
      push(node, 1, 'break');
      return;
    }
    if (el.classList.contains(GT_WORD_CLASS)) {
      push(node, 2, 'gt');
      return;
    }
    const paragraph = isParagraphBox(el as unknown as RunNode, name);
    if (paragraph && out.length > 0) {
      const last = out[out.length - 1];
      if (last !== undefined && last.kind !== 'break') push(node, 1, 'break');
    }
    for (const child of Array.from(el.childNodes)) visit(child);
  };
  for (const child of Array.from(root.childNodes)) visit(child);
  void multiline;
  return out;
}

/** The plain length of the editable's text (every segment counted), for a caret at its end. */
export function plainLengthOf(root: HTMLElement, multiline: boolean): number {
  const segments = segmentsOf(root, multiline);
  const last = segments[segments.length - 1];
  return last === undefined ? 0 : last.start + last.length;
}

/** The plain offset of a DOM position inside the editable, or null when it lies outside. */
export function plainOffsetOf(
  root: HTMLElement,
  node: Node,
  offset: number,
  multiline: boolean,
): number | null {
  if (!root.contains(node)) return null;
  const segments = segmentsOf(root, multiline);
  if (node.nodeType === TEXT_NODE) {
    const segment = segments.find((s) => s.node === node);
    return segment === undefined ? null : segment.start + Math.min(offset, segment.length);
  }
  /* an element position: the offset counts children; the plain offset is where the first segment
     at or after that child starts (a child without a segment, the list item's leading icon svg or
     a prompt, counts nothing: the browser places the caret before it after a click on it or Home) */
  const children = Array.from(node.childNodes);
  const starts = (n: Node): number | null => {
    const own = segments.find((s) => s.node === n);
    if (own) return own.start;
    let found: number | null = null;
    n.childNodes.forEach((c) => {
      if (found === null) found = starts(c);
    });
    return found;
  };
  for (let index = offset; index < children.length; index += 1) {
    const child = children[index];
    const start = child === undefined ? null : starts(child);
    if (start !== null) return start;
  }
  /* past the last child: the end of the element's last segment */
  let end = 0;
  for (const segment of segments) {
    if (node === segment.node || node.contains(segment.node)) end = segment.start + segment.length;
  }
  return end;
}

/** The plain offsets of the window selection inside the editable, or null when it lies outside. */
export function selectionOffsets(root: HTMLElement, multiline: boolean): [number, number] | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const start = plainOffsetOf(root, range.startContainer, range.startOffset, multiline);
  const end = plainOffsetOf(root, range.endContainer, range.endOffset, multiline);
  if (start === null || end === null) return null;
  return start <= end ? [start, end] : [end, start];
}

/** The DOM position of a plain offset, or null when the editable holds no such character. */
function positionOf(
  root: HTMLElement,
  multiline: boolean,
  at: number,
): { node: Node; offset: number } | null {
  const segments = segmentsOf(root, multiline);
  for (const segment of segments) {
    if (at < segment.start || at > segment.start + segment.length) continue;
    if (segment.kind === 'text') return { node: segment.node, offset: at - segment.start };
    /* an atom (the mark, a break): before it or after it */
    const parent = segment.node.parentNode;
    if (!parent) continue;
    const index = Array.from(parent.childNodes).indexOf(segment.node as ChildNode);
    return { node: parent, offset: at === segment.start ? index : index + 1 };
  }
  const last = segments[segments.length - 1];
  if (last === undefined) return { node: root, offset: root.childNodes.length };
  if (last.kind === 'text') return { node: last.node, offset: last.length };
  const parent = last.node.parentNode ?? root;
  return {
    node: parent,
    offset: Array.from(parent.childNodes).indexOf(last.node as ChildNode) + 1,
  };
}

/**
 * The remote caret hooks (gslides-parity SPEC-3 4.4; the chrome's RemotePresence draws against
 * them): the DOM position of a collaborator's plain offset inside a run, and the client rectangles
 * of a plain range, so a remote caret and selection land on the characters they name in a run
 * that is being edited or merely rendered. Null when the run holds no such character.
 */
export function positionForPlainOffset(
  root: HTMLElement,
  multiline: boolean,
  at: number,
): { node: Node; offset: number } | null {
  return positionOf(root, multiline, at);
}

export function rectsForPlainRange(
  root: HTMLElement,
  multiline: boolean,
  range: readonly [number, number],
): DOMRect[] {
  const start = positionOf(root, multiline, Math.min(range[0], range[1]));
  const end = positionOf(root, multiline, Math.max(range[0], range[1]));
  if (!start || !end || typeof document === 'undefined') return [];
  const dom = document.createRange();
  try {
    dom.setStart(start.node, start.offset);
    dom.setEnd(end.node, end.offset);
  } catch {
    return [];
  }
  const rects = Array.from(dom.getClientRects());
  if (rects.length > 0) return rects;
  const one = dom.getBoundingClientRect();
  return one.width === 0 && one.height === 0 ? [] : [one];
}

/** Restores the window selection to plain offsets inside the editable. */
export function restoreSelection(
  root: HTMLElement,
  multiline: boolean,
  range: readonly [number, number],
): void {
  const selection = window.getSelection();
  if (!selection) return;
  const start = positionOf(root, multiline, range[0]);
  const end = positionOf(root, multiline, range[1]);
  if (!start || !end) return;
  const dom = document.createRange();
  dom.setStart(start.node, start.offset);
  dom.setEnd(end.node, end.offset);
  selection.removeAllRanges();
  selection.addRange(dom);
}

/** The editable's HTML from a canonical Text, as the renderer draws it (one `.para` per paragraph on a multiline pointer). */
export function editableHtml(text: Markup, multiline: boolean): string {
  return multiline
    ? renderParagraphs(text, { gtWord: true }, true)
    : renderParagraphs(text, { gtWord: true });
}

// ---------------------------------------------------------------------------------------------
// The caret

/** Where the caret lands on mount: at the client point of the click, at the start, at the end, or over everything. */
/**
 * Where a session's caret lands: a point (the caret there; with `word` the word at the point is
 * selected, so typing replaces it, docs/archive/rounds/POLISH.md 2.4 item 30), the start, the end, or everything.
 */
export type CaretPlacement = { x: number; y: number; word?: boolean } | 'start' | 'end' | 'all';

type CaretDocument = Document & {
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
};

/** The collapsed range at a client point inside `element`, through either browser API; null when neither answers inside it. */
function caretRangeAt(x: number, y: number, element: HTMLElement): Range | null {
  const doc = document as CaretDocument;
  if (typeof doc.caretPositionFromPoint === 'function') {
    const position = doc.caretPositionFromPoint(x, y);
    if (position && element.contains(position.offsetNode)) {
      const range = document.createRange();
      range.setStart(position.offsetNode, position.offset);
      range.collapse(true);
      return range;
    }
  }
  if (typeof doc.caretRangeFromPoint === 'function') {
    const range = doc.caretRangeFromPoint(x, y);
    if (range && element.contains(range.startContainer)) return range;
  }
  return null;
}

/** Places the selection inside `element`: at the point when it lands inside, else at the start, the end (or over everything). */
export function placeCaret(element: HTMLElement, caret: CaretPlacement): void {
  const selection = window.getSelection();
  if (!selection) return;
  let range = typeof caret === 'object' ? caretRangeAt(caret.x, caret.y, element) : null;
  if (range === null) {
    range = document.createRange();
    range.selectNodeContents(element);
    if (caret !== 'all') range.collapse(caret === 'start');
  }
  selection.removeAllRanges();
  selection.addRange(range);
  /* the word at the point (item 30): the word the caret's text node holds around the caret, so a
     caret that landed before "2" in "Step 2" selects "2" and one inside "Step" selects "Step".
     The browser's own word walk (`selection.modify` backward then forward) took the previous
     word from a caret at a word's start (VERIFICATION.md "Polish round, pass 1" finding 12: " plus"
     typed after the double click gave "Step plus2" and "Ste plusp 2"). A point on white space
     keeps the caret alone */
  if (typeof caret === 'object' && caret.word === true) {
    const word = wordRangeInNode(range.startContainer, range.startOffset);
    if (word !== null) {
      const wordRange = document.createRange();
      wordRange.setStart(word.node, word.start);
      wordRange.setEnd(word.node, word.end);
      selection.removeAllRanges();
      selection.addRange(wordRange);
    }
  }
}

/** A character a word is made of: a letter, a digit or an apostrophe inside it (schema text.ts titleCase's class). */
const WORD_GLYPH = /[\p{L}\p{N}'’]/u;

/**
 * The word around an offset of a text node: the run of word characters that holds the offset,
 * taking the character after the caret first (a caret at a word's start belongs to that word)
 * and the one before it otherwise. Null when the caret is not in a text node or touches no word.
 */
export function wordRangeInNode(
  node: Node,
  offset: number,
): { node: Text; start: number; end: number } | null {
  if (node.nodeType !== Node.TEXT_NODE) return null;
  const text = (node as Text).data;
  const isWord = (at: number) => at >= 0 && at < text.length && WORD_GLYPH.test(text[at] ?? '');
  let start = offset;
  let end = offset;
  if (isWord(offset)) {
    end = offset + 1;
    while (isWord(end)) end += 1;
    while (isWord(start - 1)) start -= 1;
  } else if (isWord(offset - 1)) {
    start = offset - 1;
    while (isWord(start - 1)) start -= 1;
  } else return null;
  return { node: node as Text, start, end };
}

/** True when the editable holds no text (the prompt does not count). */
function isEmptyEditable(element: HTMLElement): boolean {
  return textFromNode(element, { multiline: true }).trim() === '';
}

/** The plain text of a Text with one character per paragraph break (the offsets the marks use). */
function plainOf(text: Markup): string {
  return text
    .split('\n')
    .map((paragraph) =>
      parseText(paragraph)
        .map((run) => run.t)
        .join(''),
    )
    .join('\n');
}

/** The four arrows as the direction a cell session leaves in (docs/archive/rounds/FEATURES.md 2.2 rank 5). */
export type CellArrow = 'left' | 'right' | 'up' | 'down';

/** The plain offsets of the selection and the text's length, for the edge tests below. */
function selectionEdges(
  element: HTMLElement,
  multiline: boolean,
): { start: number; end: number; length: number } | null {
  const range = selectionOffsets(element, multiline);
  if (range === null) return null;
  return { start: range[0], end: range[1], length: plainLengthOf(element, multiline) };
}

/**
 * The client rectangle of the line the selection's focus sits on, or null when the browser draws
 * none. Chromium answers no rectangle for a collapsed range (measured: `getClientRects()` empty,
 * `getBoundingClientRect()` all zeros), so the range is widened by one character, forward when a
 * character follows and backward otherwise, and the first rectangle of that character is the
 * caret's line.
 */
function caretRect(): DOMRect | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0).cloneRange();
  range.collapse(false);
  const node = range.startContainer;
  const offset = range.startOffset;
  if (node.nodeType === Node.TEXT_NODE) {
    const length = node.textContent?.length ?? 0;
    if (offset < length) range.setEnd(node, offset + 1);
    else if (offset > 0) range.setStart(node, offset - 1);
  } else if (node.childNodes.length > 0) {
    if (offset < node.childNodes.length) range.setEnd(node, offset + 1);
    else range.setStart(node, offset - 1);
  }
  const rects = range.getClientRects();
  const rect = rects.length > 0 ? rects[0] : range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0))
    return null;
  return rect;
}

/**
 * Whether an arrow pressed in a cell leaves it (docs/archive/rounds/FEATURES.md 2.2 rank 5; audit-objects 6:
 * Google, Notion, Pitch and Keynote all cross cells with the arrows). A plain arrow crosses from a
 * collapsed caret at the text's edge: Right when the caret is at the text's end, Left when it is
 * at the start, Up when it sits on the first visual line and Down when it sits on the last, read
 * from the caret's rectangle against the text's line boxes (an empty cell has one line, so both
 * hold). With Shift a collapsed caret always crosses, whatever its place, because Shift with an
 * arrow on a table selects cells (the row `tables.range.shift-arrows`: "from an open cell
 * Shift+Right then Shift+Down draws a range over 4 cells"), and a text selection under Shift
 * crosses once its edge reaches the text's edge, so Shift+Right after the seller selected to the
 * end of the text extends into the next cell. The arrow stays the browser's everywhere else.
 */
export function arrowLeavesCell(
  element: HTMLElement,
  multiline: boolean,
  arrow: CellArrow,
  shift: boolean,
): boolean {
  const edges = selectionEdges(element, multiline);
  if (edges === null) return false;
  const collapsed = edges.start === edges.end;
  if (shift && collapsed) return true;
  if (!shift && !collapsed) return false;
  if (arrow === 'right') return edges.end === edges.length;
  if (arrow === 'left') return edges.start === 0;
  if (edges.length === 0) return true;
  const caret = caretRect();
  if (caret === null) return arrow === 'up' ? edges.start === 0 : edges.end === edges.length;
  const whole = document.createRange();
  whole.selectNodeContents(element);
  const lines = Array.from(whole.getClientRects()).filter((rect) => rect.height > 0);
  if (lines.length === 0) return true;
  const top = Math.min(...lines.map((rect) => rect.top));
  const bottom = Math.max(...lines.map((rect) => rect.bottom));
  const mid = caret.top + caret.height / 2;
  const line = Math.max(1, caret.height);
  return arrow === 'up' ? mid - top < line : bottom - mid < line;
}

// ---------------------------------------------------------------------------------------------
// The component

/** Why a session ended; the Editor decides what follows (select the block, move to a cell, undo). */
export type InlineTextEndReason =
  | 'escape'
  | 'enter'
  | 'blur'
  | 'tab'
  | 'shift-tab'
  | 'undo'
  | 'redo'
  | 'list-enter'
  | 'list-backspace'
  /** Enter on an empty list item: the item leaves the list (SPEC-2 6.2 Lists) */
  | 'list-leave'
  /**
   * an arrow at a cell's text edge (docs/archive/rounds/FEATURES.md 2.2 rank 5, `cellArrows`): the Editor opens
   * the adjacent cell with the caret at the matching edge; with Shift (`range-*`) it selects the
   * cells from this one to the adjacent one instead
   */
  | 'arrow-left'
  | 'arrow-right'
  | 'arrow-up'
  | 'arrow-down'
  | 'range-left'
  | 'range-right'
  | 'range-up'
  | 'range-down'
  | 'unmount';

/** What the toolbar reads about the caret: the plain range and the marks of the run it sits in (SPEC-2 6.2). */
export type CaretInfo = { range: [number, number]; marks: RunMarks & { b?: true } };

/**
 * Whether two caret reports say the same: the range and the marks. A keystroke reports the caret
 * twice, from the `input` event and from the `selectionchange` after it; the stage passes on a
 * change alone, so the page renders once per keystroke (Editor.tsx onCaretInfo).
 */
export function sameCaret(a: CaretInfo | null, b: CaretInfo | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.range[0] === b.range[0] &&
    a.range[1] === b.range[1] &&
    JSON.stringify(a.marks) === JSON.stringify(b.marks)
  );
}

/** A slide the link popover can point at: its id and the title the filmstrip shows. */
export type SlideTarget = { id: string; title: string };

/** The four positions of Slides in this presentation, in Google's order, with their labels. */
export const SLIDE_LINK_POSITIONS: ReadonlyArray<{ value: SlideLinkKeyword; label: string }> = [
  { value: 'next', label: 'Next slide' },
  { value: 'previous', label: 'Previous slide' },
  { value: 'first', label: 'First slide' },
  { value: 'last', label: 'Last slide' },
];

/**
 * The link the popover writes from its two controls (docs/archive/rounds/PRODUCT.md section 2 rank 19): a slide
 * picked in Slides in this presentation wins as a slide link (`#s/<id>`, `#next`); else the URL
 * field's address completed the way `normalizeLinkInput` does; an empty field with no slide is no
 * link (null), which the Apply button reads as Remove. Pure, so link-popover.test.ts pins it.
 */
export function popoverLink(url: string, slide: string): string | null {
  if (slide !== '') {
    return (SLIDE_LINK_KEYWORDS as ReadonlyArray<string>).includes(slide)
      ? slideLinkUrl({ slide: slide as SlideLinkKeyword })
      : slideLinkUrl({ slide });
  }
  return normalizeLinkInput(url);
}

/** The select's value for a link the range carries: the slide id or keyword of a slide link, else none. */
export function popoverSlideOf(link: string | null): string {
  if (link === null) return '';
  return slideLinkTarget(link)?.slide ?? '';
}

/** The distance the link popover and the link chip keep from the window's left and right edges. */
export const POPOVER_MARGIN = 8;

/**
 * Where the link popover or the link chip stands, in the CSS pixels of its offset parent (the
 * overlay over the sheet): under the anchor's box, above it only when the window ends first and
 * the sheet has room above, and at the anchor's left edge moved left to keep `POPOVER_MARGIN` from
 * the window's right edge and never past its left one. `origin` is the offset parent's box in the
 * window and `width` and `height` the plate's drawn size. Pure, so link-popover.test.ts pins it:
 * the stage's box stood in for the overlay's, which stands `fit.left` px to its right, and the
 * width was taken as 560 px, so the popover ran 32 px past the right edge at 1440 and, 581 px wide
 * in a 390 px window, held Apply and Remove past it (the dropdown round's last visual pass, F7 and
 * its note on the phone).
 */
export function popoverPlace(input: {
  anchor: Box;
  k: number;
  width: number;
  height: number;
  origin: { left: number; top: number };
  view: { width: number; height: number };
}): { left: number; top: number } {
  const { anchor, k, width, height, origin, view } = input;
  const below = (anchor[1] + anchor[3]) * k + POPOVER_GAP;
  const above = anchor[1] * k - height - POPOVER_GAP;
  const fitsBelow = origin.top + below + height <= view.height - POPOVER_MARGIN;
  const top = fitsBelow || above < 0 ? below : above;
  const right = view.width - POPOVER_MARGIN - origin.left - width;
  const left = Math.max(POPOVER_MARGIN - origin.left, Math.min(anchor[0] * k, right));
  return { left, top };
}

/**
 * True when the extended selection of a Home or End key should stop at the visual line and not
 * the document (docs/archive/rounds/PRODUCT.md section 2 rank 18; audit-seller 18): on macOS the browser reads
 * Home as the start of the whole editable, so Shift+Home took three lines where Google Slides and
 * every text field take the line. The session moves the selection to the line boundary itself
 * through `Selection.modify` for the four keys.
 */
export function lineBoundaryKey(
  key: string,
  meta: boolean,
  alt: boolean,
): { direction: 'backward' | 'forward' } | null {
  if (meta || alt) return null;
  if (key === 'Home') return { direction: 'backward' };
  if (key === 'End') return { direction: 'forward' };
  return null;
}

export type InlineTextProps = {
  /** the run element inside the rendered slide; the component makes it editable for its lifetime */
  element: HTMLElement;
  /** the run's box in sheet pixels, for the link popover's place */
  box: Box;
  /** the edited block's box in sheet px, when the run's box is smaller (a padded text box): the link bar sits under it (docs/archive/rounds/POLISH.md 2.6 item 70) */
  blockBox?: Box | null;
  /** the stage scale */
  k: number;
  /** the pointer takes paragraph breaks (the four multiline pointers, gslides-parity SPEC 7.4) */
  multiline?: boolean;
  /** where the caret lands on mount; the end when absent */
  caret?: CaretPlacement;
  /** open the link popover once the session is up (Cmd K on a selected block) */
  autoLink?: boolean;
  /**
   * the run is a table cell (docs/archive/rounds/FEATURES.md 2.2 rank 5): an arrow at the text's edge ends the
   * session with its `arrow-*` reason (`range-*` with Shift) so the Editor crosses into the
   * adjacent cell; off for every other run, where the arrows stay the browser's
   */
  cellArrows?: boolean;
  /**
   * the deck's slides in order, for the popover's Slides in this presentation select (docs/archive/rounds/PRODUCT.md
   * section 2 rank 19); the popover offers the four positions alone when absent
   */
  slideTargets?: ReadonlyArray<SlideTarget>;
  /** link detection on typing (rank 9): on unless the preference turns it off */
  detectLinks?: boolean;
  /** one burst: the canonical markup after a 400 ms pause since the last keystroke, when it changed */
  onBurst?: (text: Markup) => void;
  /** the session ended with the final markup (unchanged included) and the key that ended it */
  onEnd: (text: Markup, reason: InlineTextEndReason) => void;
  /** Enter at the end of a one line list item: true when the Editor appends an item and takes over */
  onListEnter?: () => boolean;
  /** Backspace on an empty list item: true when the Editor removes it and takes over */
  onListBackspace?: () => boolean;
  /** called on every input so the Editor can re-measure the run's box */
  onInput?: () => void;
  /**
   * the clipboard's plain text before the session inserts it: true when the Editor took the
   * whole paste itself (a spreadsheet's rows into a table cell spread over the grid,
   * docs/archive/rounds/FEATURES.md 2.3 item 5) and the session inserts nothing; the session may have ended
   * inside the call
   */
  onPaste?: (text: string) => boolean;
  /** Cmd Z and Cmd Shift Z end the session and run the page's history */
  onUndo?: () => void;
  onRedo?: () => void;
  /** the caret moved or the marks changed: the toolbar's pressed state (SPEC-2 6.2) */
  onCaret?: (info: CaretInfo) => void;
  /** Tab or Shift Tab at the start of a list item, Cmd ] and Cmd [ anywhere in it: true when the Editor changed the level */
  onListLevel?: (by: 1 | -1) => boolean;
  /** Cmd ] and Cmd [ in a text block that is not a list: true when the Editor changed the indent */
  onIndent?: (by: 1 | -1) => boolean;
  /** Enter on an empty item of a list with more items: true when the Editor removes it and takes over */
  onListLeave?: () => boolean;
  /** an imperative surface for the toolbar: toggle a mark, write a colour, insert a string at the caret */
  handle?: (handle: InlineTextHandle | null) => void;
};

/** What the toolbar and the menu drive on an open session (the marks, the colours, the special characters). */
export type InlineTextHandle = {
  toggleMark: (mark: ToggleMark) => void;
  setColor: (which: 'color' | 'highlight', color: Color | null) => void;
  insertText: (text: string) => void;
  /** the plain range of the selection */
  range: () => [number, number] | null;
  /** ends the session with a reason, before the browser moves the focus (the Editor's pointer handlers) */
  end: (reason: InlineTextEndReason) => void;
};

/** The link popover (two rows) sits this many CSS pixels above the run; below it when the run is at the sheet's top. */
const POPOVER_H = 72;
const POPOVER_GAP = 6;

/** A drawn link popover or chip: its size and its offset parent's place in the window. */
type PlateFrame = { width: number; height: number; left: number; top: number };

/**
 * The editing session on one run (SPEC 6.4; gslides-parity SPEC 10.2). Mounting makes the
 * element editable, strips the prompt and places the caret; every keystroke restarts the 400 ms
 * burst timer whose tick hands the markup to `onBurst`; Enter breaks a paragraph on a multiline
 * pointer and ends the session elsewhere (a list item asks the Editor to append first); Esc, Tab,
 * a blur outside the popover and Cmd Z end it too, each with its reason; an unmount before the
 * end (the slide changed under the edit) ends it as `unmount`. When the final markup equals the
 * original the run's markup is restored, so no browser artifact survives. One element is one
 * session: the Editor keys the component by the run it edits.
 */
export function InlineText({
  element,
  box,
  blockBox = null,
  k,
  multiline = false,
  caret = 'end',
  autoLink = false,
  cellArrows = false,
  slideTargets = [],
  detectLinks = true,
  onBurst,
  onEnd,
  onListEnter,
  onListBackspace,
  onInput,
  onPaste,
  onUndo,
  onRedo,
  onCaret,
  onListLevel,
  onIndent,
  onListLeave,
  handle: onHandle,
}: InlineTextProps) {
  const originalHtml = useRef('');
  const originalText = useRef('');
  const lastBurst = useRef('');
  const done = useRef(false);
  const burstTimer = useRef(0);
  /* this session's entry in heldBurstFlushes while its burst timer runs */
  const heldFlush = useRef<(() => void) | null>(null);
  const popover = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLDivElement>(null);
  /* the drawn size of the popover or the chip and the box of their offset parent, read once drawn
     (popoverPlace) */
  const [plateFrame, setPlateFrame] = useState<PlateFrame | null>(null);
  const linkField = useRef<HTMLInputElement>(null);
  /* the shared dropdown the studio hands the viewer (select-slot.ts; DROPDOWNS.md 3.13): absent
     with no provider, where the URL field works alone */
  const SlideSelect = useContext(SelectSlot);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  /* the popover's Slides in this presentation pick: a keyword, a slide id or none */
  const [linkSlide, setLinkSlide] = useState('');
  /* the words the popover links, shown under the Link label so the seller sees the target */
  const [linkText, setLinkText] = useState('');
  /* the range carries a link already: the popover shows Remove */
  const [linkExisting, setLinkExisting] = useState(false);
  /* the chip under a linked word the caret sits in: its address, with Change and Remove
     (docs/archive/rounds/PRODUCT.md section 2 rank 19) */
  const [chipHref, setChipHref] = useState<string | null>(null);
  const linkOpenRef = useRef(false);
  linkOpenRef.current = linkOpen;
  /* the plain range the link popover writes on: captured before the field takes the focus and
     the browser's selection with it (docs/FOCUS.md rank 2) */
  const linkTarget = useRef<[number, number] | null>(null);
  /* parked: the focus sits on a transient chrome control (a toolbar button, a swatch, a menu row)
     and the session waits with its range (blurVerdict) */
  const parked = useRef(false);
  const parkedRange = useRef<[number, number] | null>(null);
  /* the latest callbacks, so the listeners bound once see them */
  const callbacks = useRef({
    onBurst,
    onEnd,
    onListEnter,
    onListBackspace,
    onInput,
    onPaste,
    onUndo,
    onRedo,
    onCaret,
    onListLevel,
    onIndent,
    onListLeave,
    onHandle,
  });
  callbacks.current = {
    onBurst,
    onEnd,
    onListEnter,
    onListBackspace,
    onInput,
    onPaste,
    onUndo,
    onRedo,
    onCaret,
    onListLevel,
    onIndent,
    onListLeave,
    onHandle,
  };
  const options = useRef({ multiline, caret, autoLink, detectLinks, cellArrows });
  options.current = { multiline, caret, autoLink, detectLinks, cellArrows };

  const readText = (): Markup => textFromNode(element, { multiline: options.current.multiline });

  /** The run's key for the module records (the marker, the handed text): the slide the element sits in and its `data-run`. */
  const keyOf = (): string | null => {
    const run = element.getAttribute('data-run');
    const slide = element.closest('[data-slide]')?.getAttribute('data-slide');
    if (run === null || slide === null || slide === undefined) return null;
    return `${slide}:${run}`;
  };

  /** The markup the document holds as far as this session knows: the handed record, else the last burst (an element outside a slide). */
  const handed = (): Markup => {
    const key = keyOf();
    return (key === null ? undefined : handedText(key)) ?? lastBurst.current;
  };

  /** The session handed `text` to the document or absorbed it from there: the record and the last burst follow. */
  const setHanded = (text: Markup) => {
    lastBurst.current = text;
    const key = keyOf();
    if (key !== null) noteHanded(key, text);
  };

  /** The caret's range and marks, for the toolbar (SPEC-2 6.2). */
  const reportCaret = () => {
    if (done.current) return;
    const range = selectionOffsets(element, options.current.multiline);
    if (range === null) return;
    /* selectionOffsets counts the untrimmed DOM, marksOf reads the trimmed canonical text
       (readText). A Cmd+A over a run with trailing white space returns a range past that text,
       and marksOf then threw "The range 0:30 is outside a text of 27 characters" (VERIFICATION.md
       C2-F22). Clamp the range to the text as applyMark already does before it reads marks. */
    const text = readText();
    const length = plainLength(text);
    const clamped: [number, number] = [Math.min(range[0], length), Math.min(range[1], length)];
    callbacks.current.onCaret?.({ range: clamped, marks: marksOf(text, clamped) });
    /* the chip follows a collapsed caret into a linked word and leaves with it; a selection or an
       open popover shows none */
    const href =
      range[0] === range[1] && !linkOpenRef.current
        ? (linkAtCaret(element)?.getAttribute('href') ?? null)
        : null;
    setChipHref((prev) => (prev === href ? prev : href));
  };

  /** The editable's markup with the white space at the paragraph ends kept (the burst's raw form), for a rewrite that must keep a typed space. */
  const rawText = (): Markup =>
    options.current.multiline
      ? paragraphsFromNode(element)
          .map((runs) => serializeRuns(runs))
          .join(BREAK)
      : serializeRuns(runsFromNode(element));

  /** Rewrites the editable from a markup and puts the selection back at plain offsets. */
  const rewriteTo = (next: Markup, selection: readonly [number, number] | null) => {
    element.innerHTML = editableHtml(next, options.current.multiline);
    element.querySelectorAll<HTMLElement>(`.${GT_WORD_CLASS}`).forEach((mark) => {
      mark.contentEditable = 'false';
    });
    if (selection !== null) restoreSelection(element, options.current.multiline, selection);
  };

  /**
   * A collapsed caret at the end of a linked span moves just past the anchor, so the next typed
   * character, break or space belongs to the sentence and not to the link (the browser continues
   * an inline element from a caret inside it).
   */
  const nudgeCaretOutOfLink = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const node = range.startContainer;
    const el = node instanceof Element ? node : node.parentElement;
    const link = el?.closest('a') ?? null;
    if (link === null || !element.contains(link)) return;
    const probe = document.createRange();
    probe.setStart(range.startContainer, range.startOffset);
    probe.setEndAfter(link);
    if (probe.toString() !== '') return;
    const after = document.createRange();
    after.setStartAfter(link);
    after.collapse(true);
    selection.removeAllRanges();
    selection.addRange(after);
  };

  /**
   * The rewrite rule (SPEC-2 0.54): the editable's HTML is rewritten from the canonical runs only
   * at a burst boundary and only when what the DOM serializes to differs from the canonical string
   * (the browser split a run, nested two wrappers, left an empty element); the selection is
   * recorded as plain offsets before and restored after, so the caret survives. A mark toggle
   * calls it at once with the new text.
   */
  const rewriteEditable = (text: Markup) => {
    const range = selectionOffsets(element, options.current.multiline);
    element.innerHTML = editableHtml(text, options.current.multiline);
    element.querySelectorAll<HTMLElement>(`.${GT_WORD_CLASS}`).forEach((mark) => {
      mark.contentEditable = 'false';
    });
    if (range !== null) restoreSelection(element, options.current.multiline, range);
  };

  /** Ends the burst timer and leaves the held set. */
  const releaseBurst = () => {
    window.clearTimeout(burstTimer.current);
    burstTimer.current = 0;
    if (heldFlush.current !== null) heldBurstFlushes.delete(heldFlush.current);
    heldFlush.current = null;
  };

  const flushBurst = () => {
    releaseBurst();
    if (done.current) return;
    const text = readText();
    const raw = options.current.multiline
      ? paragraphsFromNode(element)
          .map((runs) => serializeRuns(runs))
          .join(BREAK)
      : serializeRuns(runsFromNode(element));
    /* the rewrite keeps the white space at the ends (burstRewrite): the write below trims it */
    const rewrite = burstRewrite(raw);
    if (rewrite !== null && text !== '' && document.activeElement === element)
      rewriteEditable(rewrite);
    if (text === handed()) {
      lastBurst.current = text;
      return;
    }
    setHanded(text);
    callbacks.current.onBurst?.(text);
  };

  /* the caret a write of the run reads (noteSessionCaret): the live caret while the session is
     open, the one it ended with after finish, which reads it before it takes the editable down */
  const endCaret = useRef<number | null>(null);
  const liveCaret = (): number | null => {
    const range = currentRange();
    if (range === null || range[0] !== range[1]) return null;
    return trimmedOffset(plainOf(rawText()), plainOf(readText()), range[0]);
  };
  const writeCaret = (): number | null => (done.current ? endCaret.current : liveCaret());

  /** The selection's plain range, or the range the session parked with when the focus sits on a chrome control. */
  const currentRange = (): [number, number] | null =>
    selectionOffsets(element, options.current.multiline) ??
    (parked.current ? parkedRange.current : null);

  /**
   * The focus comes back to the run after a parked session's control ran (a toolbar button, a
   * swatch, a menu row that changed this text): the next keystroke lands in the text, as in
   * Google Slides. A field that holds the focus keeps it.
   */
  const resumeFocus = (range: [number, number] | null) => {
    if (done.current) return;
    if (isFieldElement(document.activeElement) && document.activeElement !== element) return;
    parked.current = false;
    parkedRange.current = null;
    if (document.activeElement !== element) element.focus({ preventScroll: true });
    if (range !== null) restoreSelection(element, options.current.multiline, range);
  };

  /** One mark toggled over the selection, or the word at the caret (SPEC-2 6.2 "Text marks"). */
  const applyMark = (mark: ToggleMark) => {
    if (done.current) return;
    const text = readText();
    const selected = currentRange();
    if (selected === null) return;
    const range: [number, number] =
      selected[0] === selected[1]
        ? wordRangeAt(plainOf(text), selected[0])
        : [selected[0], Math.min(selected[1], plainLength(text))];
    if (range[0] >= range[1]) return;
    const next = canonicalText(toggleMark(text, range, mark));
    if (next === text) return;
    const keep = selected;
    element.innerHTML = editableHtml(next, options.current.multiline);
    element.querySelectorAll<HTMLElement>(`.${GT_WORD_CLASS}`).forEach((m) => {
      m.contentEditable = 'false';
    });
    resumeFocus(keep);
    callbacks.current.onInput?.();
    reportCaret();
    scheduleBurst();
  };

  const applyColor = (which: 'color' | 'highlight', color: Color | null) => {
    if (done.current) return;
    const text = readText();
    const selected = currentRange();
    if (selected === null) return;
    const range: [number, number] =
      selected[0] === selected[1] ? wordRangeAt(plainOf(text), selected[0]) : selected;
    if (range[0] >= range[1]) return;
    const next = canonicalText(colorRange(text, range, which, color));
    if (next === text) return;
    element.innerHTML = editableHtml(next, options.current.multiline);
    element.querySelectorAll<HTMLElement>(`.${GT_WORD_CLASS}`).forEach((m) => {
      m.contentEditable = 'false';
    });
    resumeFocus(selected);
    callbacks.current.onInput?.();
    reportCaret();
    scheduleBurst();
  };

  const insertAtCaret = (text: string) => {
    if (done.current) return;
    element.focus({ preventScroll: true });
    document.execCommand('insertText', false, text);
    callbacks.current.onInput?.();
    scheduleBurst();
  };

  const scheduleBurst = () => {
    releaseBurst();
    heldFlush.current = flushBurst;
    heldBurstFlushes.add(flushBurst);
    burstTimer.current = window.setTimeout(flushBurst, TEXT_BURST_MS);
  };

  /**
   * A collaborator's op changed this run (SPEC-3 3.5): the editable takes the document's markup
   * with the unflushed keystrokes re-applied and the caret shifted (`absorbedText`, against the
   * text the session and the document last agreed on, `handed`); the next burst then diffs
   * against the document's text (textBurstMutation), so nothing lands twice and nothing is lost.
   * The route announces every remote Text change through TEXT_CHANGED_EVENT.
   */
  const absorbRemote = (remote: Markup, splices?: ReadonlyArray<TextSplice>) => {
    if (done.current) return;
    const base = handed();
    if (remote === base) {
      lastBurst.current = remote;
      return;
    }
    const wasParked = parked.current;
    /* the editable's text as a write sends it and as it stands, with the space just typed before
       the next word (absorbedSession keeps it; the trimmed text alone lost it) */
    const next = absorbedSession({
      base,
      raw: rawText(),
      trimmed: readText(),
      remote,
      selection: currentRange(),
      ...(splices === undefined ? {} : { splices }),
    });
    element.innerHTML = editableHtml(next.text, options.current.multiline);
    element.querySelectorAll<HTMLElement>(`.${GT_WORD_CLASS}`).forEach((mark) => {
      mark.contentEditable = 'false';
    });
    /* a parked session whose text a chrome control changed (the toolbar's Italic, a swatch, a
       Format menu row) takes the focus back with its range: the control's work is done */
    if (wasParked) resumeFocus(next.selection);
    else if (next.selection !== null && document.activeElement === element) {
      restoreSelection(element, options.current.multiline, next.selection);
    }
    if (document.activeElement === element) keepSpaceBeforeCaret();
    setHanded(remote);
    callbacks.current.onInput?.();
    reportCaret();
    if (next.text !== remote) scheduleBurst();
  };

  const onTextChanged = (e: Event) => {
    /* the listeners leave one tick after the session ends (the deferred teardown below); a change
       announced in that tick belongs to no session and must leave no marker behind */
    if (done.current) return;
    const detail = (e as CustomEvent<TextChangedDetail>).detail;
    if (detail === undefined) return;
    const run = element.getAttribute('data-run');
    if (run !== `${detail.blockId}/${detail.pointer}`) return;
    const slide = element.closest('[data-slide]')?.getAttribute('data-slide');
    if (slide !== null && slide !== undefined && slide !== detail.slideId) return;
    if (detail.text === handed()) {
      lastBurst.current = detail.text;
      return;
    }
    noteAbsorbed(runKey(detail.slideId, detail.blockId, detail.pointer), detail.text);
    absorbRemote(detail.text, detail.splices);
  };

  const finish = (reason: InlineTextEndReason) => {
    if (done.current) return;
    done.current = true;
    /* the final write below carries the held keystrokes */
    releaseBurst();
    const text = readText();
    /* the final write diffs like a burst: the caret it ends at, read while the run is editable */
    endCaret.current = liveCaret();
    element.removeAttribute('contenteditable');
    element.removeAttribute('spellcheck');
    element.classList.remove('ts-editing');
    delete element.dataset.placeholder;
    /* nothing changed since the render: the rendered markup comes back, browser artifacts gone;
       the prompt of an empty placeholder comes back the same way */
    if (text === originalText.current) element.innerHTML = originalHtml.current;
    callbacks.current.onEnd(text, reason);
  };

  /**
   * The link popover (Cmd K, the toolbar's Insert link, Insert > Link): the range it writes on is
   * read now, before the field takes the focus and the browser's selection with it (audit-text
   * row 43 saw the address land as text at the collapsed caret). A selection is the range; a caret
   * inside a link takes that link's whole extent; a caret elsewhere takes the word around it, as
   * Google's Insert link does. The field shows the range's link when it has one.
   */
  const openLink = () => {
    if (done.current) return;
    const text = readText();
    const selected = currentRange();
    let range: [number, number] | null = null;
    if (selected !== null) {
      range =
        selected[0] === selected[1]
          ? (linkExtentAt(text, selected[0]) ?? wordRangeAt(plainOf(text), selected[0]))
          : [selected[0], Math.min(selected[1], plainLength(text))];
      if (range[0] >= range[1]) range = null;
    }
    linkTarget.current = range;
    const existing =
      (range === null ? linkAtCaret(element)?.getAttribute('href') : linkOfRange(text, range)) ??
      null;
    const slide = popoverSlideOf(existing);
    setLinkValue(existing !== null && slide === '' ? existing : '');
    setLinkSlide(slide);
    setLinkText(range === null ? '' : plainOf(text).slice(range[0], range[1]));
    setLinkExisting(existing !== null);
    setChipHref(null);
    setLinkOpen(true);
    window.setTimeout(() => linkField.current?.focus(), 0);
  };

  /**
   * Link detection (docs/archive/rounds/PRODUCT.md section 2 rank 9; Google's Tools > Preferences > Link
   * detection): the token typed before the caret becomes a link as the space or the Enter lands,
   * when it reads as a web or mail address (marks.ts detectLinkBefore) and carries no link yet.
   * The typed letters go first as their own burst, then the link travels as a marks only write
   * (a `text.mark` of the span in plain offsets, textBurstMutation), which the controller's
   * typing group never joins (typing-key.ts), so one Cmd+Z removes the link and keeps the text.
   * `afterSpace` reads
   * the token before the space that has just landed; the caret keeps its place.
   */
  const autoLinkBeforeCaret = (afterSpace: boolean): boolean => {
    if (done.current || !options.current.detectLinks) return false;
    const selected = selectionOffsets(element, options.current.multiline);
    if (selected === null || selected[0] !== selected[1]) return false;
    const raw = rawText();
    const plain = plainOf(raw);
    const found = detectLinkBefore(plain, afterSpace ? selected[0] - 1 : selected[0]);
    if (found === null) return false;
    const runs = parseText(raw.split(BREAK).join(' '));
    let offset = 0;
    for (const run of runs) {
      const end = offset + run.t.length;
      if (run.link !== undefined && end > found.range[0] && offset < found.range[1]) return false;
      offset = end;
    }
    flushBurst();
    const next = canonicalText(linkRange(raw, found.range, found.url));
    if (next === raw) return false;
    rewriteTo(next, selected);
    /* the space the seller typed sits at the end of its line, collapsed by layout, and Chromium
       drops collapsed white space as insignificant on the next keystroke: it is kept as the
       no break space Chromium itself writes for a trailing space (runsFromNode reads it back
       as a space) */
    if (afterSpace) keepTrailingSpace();
    flushBurst();
    callbacks.current.onInput?.();
    reportCaret();
    return true;
  };

  /** The last text node before the caret ends in a space: it becomes a no break space so layout keeps it. */
  const keepTrailingSpace = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== TEXT_NODE) return;
    const value = node.nodeValue ?? '';
    if (range.startOffset !== value.length || !value.endsWith(' ')) return;
    node.nodeValue = `${value.slice(0, -1)}\u00a0`;
    const after = document.createRange();
    after.setStart(node, value.length);
    after.collapse(true);
    selection.removeAllRanges();
    selection.addRange(after);
  };

  /**
   * The space right before the caret after the editable was written again (absorbRemote) stays
   * where layout would collapse it: at the end of its text node, or before another space (the
   * person's space before the next word kept in front of another person's word that begins with
   * one). It becomes the no break space Chromium writes itself, at the end of a text node of its
   * own, which runsFromNode reads back as a space; Chromium turns it back into a space when the
   * next letter lands. Measured on Chromium (build/r2.md "Realtime round fix round 3"): a plain
   * space written at a text node's end was dropped by the next keystroke ("tb1u").
   */
  const keepSpaceBeforeCaret = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (!range.collapsed) return;
    const node = range.startContainer;
    if (node.nodeType !== TEXT_NODE || !element.contains(node)) return;
    const value = node.nodeValue ?? '';
    const at = range.startOffset;
    if (at === 0 || value.charAt(at - 1) !== ' ') return;
    if (at < value.length) {
      if (!/\s/.test(value.charAt(at))) return;
      (node as Text).splitText(at);
    }
    keepTrailingSpace();
  };

  /** Removes the link of the whole linked span around a range or the caret (the chip's Remove, the popover's Remove). */
  const removeLinkAt = (range: [number, number] | null) => {
    if (done.current) return;
    const text = readText();
    const selected = range ?? currentRange();
    if (selected === null) return;
    /* the whole linked span around the caret or the selection's start; a selection with no link
       around its start clears the range itself */
    const extent = linkExtentAt(text, selected[0]);
    const target: [number, number] | null =
      extent ??
      (selected[0] < selected[1] ? [selected[0], Math.min(selected[1], plainLength(text))] : null);
    if (target === null) return;
    const next = canonicalText(linkRange(text, target, null));
    if (next === text) return;
    rewriteTo(next, selected);
    parked.current = false;
    parkedRange.current = null;
    element.focus({ preventScroll: true });
    restoreSelection(element, options.current.multiline, selected);
    setChipHref(null);
    callbacks.current.onInput?.();
    reportCaret();
    scheduleBurst();
  };

  /* the deferred teardown (see below) and the listener removal it runs */
  const pending = useRef(0);
  const listeners = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    /* React's StrictMode simulates an unmount right after mount (chrome/lib/useMountEffect.ts
       explains the device): the teardown waits one tick, and a re-run inside that tick keeps the
       session instead of restoring the run and starting over. Measured during the M3 integration:
       under the dev server's StrictMode the synchronous cleanup ended every inline edit at once,
       leaving the run editable with no listeners. */
    const later = () => {
      pending.current = window.setTimeout(() => {
        pending.current = 0;
        listeners.current?.();
        listeners.current = null;
        if (!done.current) finish('unmount');
      }, 0);
    };
    if (pending.current) {
      window.clearTimeout(pending.current);
      pending.current = 0;
      return later;
    }
    originalHtml.current = element.innerHTML;
    originalText.current = readText();
    setHanded(originalText.current);
    /* every write of the run reads this session's caret (textBurstMutation caretPlaced) */
    const runKeyNow = keyOf();
    if (runKeyNow !== null) noteSessionCaret(runKeyNow, writeCaret);
    // the prompt of an empty placeholder is not content: it leaves for the session (SPEC 5.4); a
    // caption keeps its wording as the open field's placeholder while the field is empty, since
    // Add a caption opens the field at once (docs/archive/rounds/PRODUCT.md section 2 rank 10; Editor.css)
    const prompts = [...element.querySelectorAll<HTMLElement>('[data-prompt]')];
    if (element.tagName === 'FIGCAPTION' && prompts[0] !== undefined)
      element.dataset.placeholder = prompts[0].textContent ?? '';
    prompts.forEach((prompt) => prompt.remove());
    element.querySelectorAll<HTMLElement>(`.${GT_WORD_CLASS}`).forEach((mark) => {
      mark.contentEditable = 'false';
    });
    element.contentEditable = 'true';
    // the browser's spelling marks stay on (gslides-parity SPEC 7.2.11)
    element.spellcheck = true;
    element.classList.add('ts-editing');
    element.focus({ preventScroll: true });
    placeCaret(element, options.current.caret);
    if (options.current.autoLink) openLink();
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      const boundary = lineBoundaryKey(e.key, meta, e.altKey);
      if (boundary !== null) {
        /* Home and End, with or without Shift, reach the visual line's ends (rank 18) */
        const selection = window.getSelection();
        if (selection && typeof selection.modify === 'function') {
          e.preventDefault();
          e.stopPropagation();
          selection.modify(e.shiftKey ? 'extend' : 'move', boundary.direction, 'lineboundary');
          reportCaret();
          return;
        }
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (meta) return;
        /* the address typed before the caret becomes a link as Enter lands (rank 9) */
        if (autoLinkBeforeCaret(false)) nudgeCaretOutOfLink();
        // Shift Enter is the same break as Enter (gslides-parity SPEC 0.10)
        if (options.current.multiline) {
          document.execCommand('insertLineBreak');
          scheduleBurst();
          return;
        }
        /* Enter twice on an empty item leaves the list (SPEC-2 6.2 Lists) */
        if (isEmptyEditable(element) && callbacks.current.onListLeave?.() === true) {
          finish('list-leave');
          return;
        }
        if (callbacks.current.onListEnter?.() === true) {
          finish('list-enter');
          return;
        }
        finish('enter');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish('escape');
      } else if (
        options.current.cellArrows &&
        !meta &&
        !e.altKey &&
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown')
      ) {
        /* an arrow at the cell's text edge leaves the cell (docs/archive/rounds/FEATURES.md 2.2 rank 5): the
           Editor opens the adjacent cell at the matching edge, or with Shift selects the cells
           between; anywhere else the arrow moves the caret as the browser does */
        const arrow = e.key.slice(5).toLowerCase() as CellArrow;
        if (arrowLeavesCell(element, options.current.multiline, arrow, e.shiftKey)) {
          e.preventDefault();
          e.stopPropagation();
          finish(`${e.shiftKey ? 'range' : 'arrow'}-${arrow}`);
          return;
        }
      } else if (e.key === 'Tab' && !meta && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        /* Tab in a list item raises its level wherever the caret sits, Shift Tab lowers it
           (SPEC-2 6.2; docs/archive/rounds/POLISH.md 2.3 item 15): Google nests the item from any caret
           position, and a Tab after "Two" that ended the session left the next words after "One" */
        if (callbacks.current.onListLevel?.(e.shiftKey ? -1 : 1) === true) return;
        finish(e.shiftKey ? 'shift-tab' : 'tab');
      } else if (meta && !e.altKey && bracketOf(e) !== null) {
        /* Increase and Decrease indent, Chrome's Forward and Back on macOS: always prevented (0.55);
           the bracket keys by their place on other layouts (keys.ts bracketOf) */
        e.preventDefault();
        e.stopPropagation();
        const by: 1 | -1 = bracketOf(e) === ']' ? 1 : -1;
        if (callbacks.current.onListLevel?.(by) === true) return;
        callbacks.current.onIndent?.(by);
      } else if (meta && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        e.stopPropagation();
        applyMark('i');
      } else if (meta && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        e.stopPropagation();
        applyMark('u');
      } else if (meta && !e.altKey && e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        e.stopPropagation();
        applyMark('s');
      } else if (meta && !e.altKey && !e.shiftKey && e.key === '.') {
        e.preventDefault();
        e.stopPropagation();
        applyMark('sup');
      } else if (meta && !e.altKey && !e.shiftKey && e.key === ',') {
        e.preventDefault();
        e.stopPropagation();
        applyMark('sub');
      } else if (e.key === 'Backspace' && !meta && callbacks.current.onListBackspace) {
        if (isEmptyEditable(element) && callbacks.current.onListBackspace() === true) {
          e.preventDefault();
          finish('list-backspace');
        }
      } else if (meta && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        // finish ends the session (its own re-render); the undo runs on the next task so its
        // document change is a re-render of its own and is not batched away with the session end
        // (build-4/hotfix-4.md cause W10: the undo changed the document but the run stayed stale)
        finish(e.shiftKey ? 'redo' : 'undo');
        const step = e.shiftKey ? callbacks.current.onRedo : callbacks.current.onUndo;
        window.setTimeout(() => step?.(), 0);
      } else if (meta && !e.altKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        finish('redo');
        callbacks.current.onRedo?.();
      } else if (meta && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        /* bold on the run model like the other marks, never execCommand (SPEC-2 0.54) */
        e.preventDefault();
        e.stopPropagation();
        applyMark('b');
      } else if (meta && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        openLink();
      }
      /* a printable key at the very end of a linked span lands after the link, as the store's
         splice places it (schema/text.ts insertPlain; Google Slides): the browser would continue
         the anchor from a caret inside its last text node */
      if (!meta && !e.altKey && e.key.length === 1) nudgeCaretOutOfLink();
      /* every key without Cmd, Ctrl or Alt is the run's own (a letter, Backspace, Delete, the
         arrows, Home, End): the browser edits the text and the page's key owners never see it
         (measured on the dev server: the shell's document listener prevented Backspace) */
      if (!meta && !e.altKey) e.stopPropagation();
    };
    const onInputEvent = (e: Event) => {
      markGtInEditable(element);
      callbacks.current.onInput?.();
      scheduleBurst();
      reportCaret();
      /* a space that has just landed closes the address before it (rank 9) */
      const input = e as InputEvent;
      if (input.inputType === 'insertText' && input.data !== null && /\s$/.test(input.data ?? ''))
        autoLinkBeforeCaret(true);
    };
    /* a double click inside the session is the browser's word selection (A1 rule 3); on a dotted
       address the browser stops at the dot, so the selection is widened to the address (rank 9) */
    const onDoubleClick = () => {
      if (done.current) return;
      window.setTimeout(() => {
        const selected = selectionOffsets(element, options.current.multiline);
        if (selected === null) return;
        const plain = plainOf(rawText());
        const at =
          selected[0] === selected[1] ? selected[0] : Math.floor((selected[0] + selected[1]) / 2);
        const range = addressRangeAt(plain, at);
        if (range === null || (range[0] === selected[0] && range[1] === selected[1])) return;
        restoreSelection(element, options.current.multiline, range);
        reportCaret();
      }, 0);
    };
    const onSelectionChange = () => {
      if (document.activeElement !== element) return;
      /* the caret stays inside the run: a click on an item's leading icon or Home before it puts
         the browser's caret outside the editable (before it, in the item above's text); it comes
         back to the start, or to the end when it landed after the run (SPEC-2 6.2 Lists) */
      const selection = window.getSelection();
      const anchor = selection?.anchorNode ?? null;
      if (
        anchor !== null &&
        !element.contains(anchor) &&
        selectionOffsets(element, options.current.multiline) === null
      ) {
        const before =
          (element.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
        const length = plainLengthOf(element, options.current.multiline);
        restoreSelection(element, options.current.multiline, before ? [0, 0] : [length, length]);
      }
      reportCaret();
    };
    document.addEventListener('selectionchange', onSelectionChange);
    callbacks.current.onHandle?.({
      toggleMark: applyMark,
      setColor: applyColor,
      insertText: insertAtCaret,
      range: () => selectionOffsets(element, options.current.multiline),
      end: finish,
    });
    reportCaret();
    const onBlur = (e: FocusEvent) => {
      const to = e.relatedTarget;
      if (to instanceof Node && popover.current?.contains(to)) return;
      /* the focus moved to an element the run sits inside (a closing menu returning it to the
         block, a press on the block's own padding): it comes back to the text on the next tick */
      const verdict =
        to instanceof Node && to.contains(element) ? 'park-and-refocus' : blurVerdictOf(to);
      if (verdict === 'end') {
        finish('blur');
        return;
      }
      /* parked (blurVerdict): the range waits for the control's click; a button gives the focus
         back on the next tick, once its click has read the range, unless something else took it
         (a plate that opened and focused its first swatch, a dialog) */
      parked.current = true;
      parkedRange.current = selectionOffsets(element, options.current.multiline);
      if (verdict === 'park-and-refocus') {
        window.setTimeout(() => {
          if (done.current || !parked.current) return;
          if (document.activeElement !== to) return;
          resumeFocus(parkedRange.current);
        }, 0);
      }
    };
    const onFocus = () => {
      /* the focus came back by itself (a click in the run, the shell returning it): unparked */
      parked.current = false;
      parkedRange.current = null;
    };
    /* a pointer button is held: the press that opens a plate or a menu; the run takes the focus
       back after a chrome surface only once the button is up (resumeAfterChrome) */
    let pressing = false;
    const onDocPointerUp = () => {
      pressing = false;
    };
    /**
     * The focus left a transient chrome surface for the body (a menu row or a plate option was
     * picked and its plate unmounted) or came back to the button or title a closing plate returns
     * it to (Escape on a menu): the parked session takes the focus back with its range on the next
     * tick, so the next keystroke lands in the text as after a toolbar button's click and as Google
     * Slides continues at the caret after a Format menu pick (docs/archive/rounds/RETURN.md 2.14 item 2). Nothing
     * moves while a plate or menu is still open, while a pointer button is down (the press that
     * opens one), when a field or a dialog took the focus, or when the pick armed a draw tool or
     * Paint format on the stage (`data-tool`, `data-paint`): the press that places the box must
     * find the stage free, and it does when the session stays parked (onDocPointerDown ends it).
     */
    const resumeAfterChrome = () => {
      window.setTimeout(() => {
        if (done.current || !parked.current || pressing) return;
        if (chromePlateOpen()) return;
        if (
          document.querySelector(
            '.ts-stagewrap.ts-editor[data-tool], .ts-stagewrap.ts-editor[data-paint]',
          ) !== null
        )
          return;
        const active = document.activeElement;
        if (active === element || isFieldElement(active)) return;
        if (active !== null && active !== document.body && !isTransientTarget(active)) return;
        resumeFocus(parkedRange.current);
      }, 0);
    };
    /* while parked, the focus settling anywhere but the run, the popover or a transient chrome
       surface ends the session (a dialog's field, the notes pane, a filmstrip card) */
    const onDocFocusIn = (e: FocusEvent) => {
      if (!parked.current || done.current) return;
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (element.contains(target) || popover.current?.contains(target)) return;
      /* the size field holds the focus for its typed value; the run resumes when it blurs */
      if (isParkingField(target)) return;
      if (isTransientTarget(target) && !isFieldElement(target)) {
        resumeAfterChrome();
        return;
      }
      /* a closing menu returns the focus to the block it opened on (ContextMenu returnFocusTo);
         the run is inside it, so the session takes the focus back rather than ending */
      if (target.contains(element)) {
        resumeFocus(parkedRange.current);
        return;
      }
      finish('blur');
    };
    // The second click of a double click that opened this session keeps the caret (SPEC 6.4:
    // double click to edit). The first click makes the run editable and its prompt leaves, so an
    // empty placeholder collapses to the caret; the second click of the double lands beside the
    // run, and its native focus shift would blur and end the session the first click just opened
    // (the /new title placeholder, VERIFICATION-3 finding 45). Preventing the default on that
    // second mousedown keeps the focus in the editable. A double click on a run that already
    // holds text lands inside the editable, so the browser's own word selection is untouched, and
    // a session that has already ended (done) never swallows a click.
    const onDocMouseDown = (e: MouseEvent) => {
      const insideEditable = e.target instanceof Node && element.contains(e.target);
      if (keepsCaretOnRepeatClick({ ended: done.current, detail: e.detail, insideEditable })) {
        e.preventDefault();
        return;
      }
      /* a parked session ends on a press anywhere but the run, the popover or a transient chrome
         surface, the way the blur ended it before the park (the run is not focused, so no blur
         will come); the Editor's own pointer handler reads the session as open for this press
         and yields, as it does for the blur */
      if (parked.current && !done.current && !insideEditable) {
        const inPopover =
          e.target instanceof Node && (popover.current?.contains(e.target) ?? false);
        if (!inPopover && !isTransientTarget(e.target) && !isParkingField(e.target)) finish('blur');
      }
    };
    /* the same end on the pointer event, which the browser fires before the mouse event: the
       Editor's pointer handlers read the session in that earlier event, and a tool armed from a
       menu while the run was parked (Insert > Text box) must find the stage free on the press
       that places the box */
    const onDocPointerDown = (e: PointerEvent) => {
      pressing = true;
      if (!parked.current || done.current) return;
      if (e.target instanceof Node && element.contains(e.target)) return;
      const inPopover = e.target instanceof Node && (popover.current?.contains(e.target) ?? false);
      if (!inPopover && !isTransientTarget(e.target) && !isParkingField(e.target)) finish('blur');
    };
    /* the focus left a chrome surface for the body: a menu or plate pick unmounted it */
    const onDocFocusOut = (e: FocusEvent) => {
      if (!parked.current || done.current) return;
      if (e.relatedTarget !== null) return;
      if (e.target instanceof Element && (isTransientTarget(e.target) || isParkingField(e.target)))
        resumeAfterChrome();
    };
    const onPaste = (e: ClipboardEvent) => {
      // pasted text lands as plain text; a line break is a paragraph break on a multiline
      // pointer and a space elsewhere (SPEC 4.2; gslides-parity SPEC 7.4)
      e.preventDefault();
      const raw = e.clipboardData?.getData('text/plain') ?? '';
      /* the Editor takes a spreadsheet's rows whole (a table cell, docs/archive/rounds/FEATURES.md 2.3 item 5)
         and may end this session doing so; the event goes no further, or the stage's own paste
         listener would read the same rows against a stage with no session and make a table */
      if (callbacks.current.onPaste?.(raw) === true) {
        e.stopPropagation();
        return;
      }
      const text = options.current.multiline
        ? raw.replace(/\r\n?/g, '\n')
        : raw.replace(/\s*[\n\r]+\s*/g, ' ');
      document.execCommand('insertText', false, text);
    };
    element.addEventListener('keydown', onKey);
    element.addEventListener('input', onInputEvent);
    element.addEventListener('dblclick', onDoubleClick);
    element.addEventListener('blur', onBlur);
    element.addEventListener('focus', onFocus);
    element.addEventListener('paste', onPaste);
    document.addEventListener('mousedown', onDocMouseDown, true);
    document.addEventListener('pointerdown', onDocPointerDown, true);
    document.addEventListener('pointerup', onDocPointerUp, true);
    document.addEventListener('pointercancel', onDocPointerUp, true);
    document.addEventListener('focusin', onDocFocusIn);
    document.addEventListener('focusout', onDocFocusOut);
    window.addEventListener(TEXT_CHANGED_EVENT, onTextChanged);
    listeners.current = () => {
      element.removeEventListener('keydown', onKey);
      element.removeEventListener('input', onInputEvent);
      element.removeEventListener('dblclick', onDoubleClick);
      element.removeEventListener('blur', onBlur);
      element.removeEventListener('focus', onFocus);
      element.removeEventListener('paste', onPaste);
      document.removeEventListener('mousedown', onDocMouseDown, true);
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      document.removeEventListener('pointerup', onDocPointerUp, true);
      document.removeEventListener('pointercancel', onDocPointerUp, true);
      document.removeEventListener('focusin', onDocFocusIn);
      document.removeEventListener('focusout', onDocFocusOut);
      window.removeEventListener(TEXT_CHANGED_EVENT, onTextChanged);
      document.removeEventListener('selectionchange', onSelectionChange);
      callbacks.current.onHandle?.(null);
    };
    return later;
    // one element is one session; finish and openLink read refs and state setters only
  }, [element]);

  /**
   * The popover's write (docs/FOCUS.md rank 2; docs/archive/rounds/PRODUCT.md section 2 rank 19): the link goes
   * on the run model over the range `openLink` captured (a link mark through `linkRange`), the
   * editable is rewritten from the canonical runs with that range selected again, and the next
   * burst carries it as `text.mark` of the range in plain offsets, which the store resolves
   * against the marks it holds (never a splice of raw markup at the offsets of the editable's
   * own base: VERIFICATION.md "Product round, pass 1" finding 5). A slide picked in Slides in this
   * presentation writes the slide link form (`#s/<id>`, `#next`); an empty field with no slide
   * removes the range's link. Never execCommand('createLink'), which wrote the address as text at
   * the collapsed caret.
   */
  const closePopover = () => {
    setLinkOpen(false);
    linkTarget.current = null;
    parked.current = false;
    parkedRange.current = null;
  };

  const applyLink = (link?: string | null) => {
    if (!linkOpenRef.current) return;
    setLinkOpen(false);
    if (done.current) return;
    const url = link === undefined ? popoverLink(linkValue, linkSlide) : link;
    const range = linkTarget.current;
    linkTarget.current = null;
    if (range !== null) {
      const text = readText();
      const next = canonicalText(linkRange(text, range, url));
      if (next !== text) rewriteTo(next, null);
    }
    parked.current = false;
    parkedRange.current = null;
    element.focus({ preventScroll: true });
    if (range !== null) restoreSelection(element, options.current.multiline, range);
    callbacks.current.onInput?.();
    reportCaret();
    scheduleBurst();
  };

  const cancelLink = () => {
    const range = linkTarget.current;
    closePopover();
    element.focus({ preventScroll: true });
    if (range !== null) restoreSelection(element, options.current.multiline, range);
    reportCaret();
  };

  const onLinkKey = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyLink();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelLink();
    }
  };

  /* the focus leaving the popover for anything but its own controls applies the field, as the
     one field popover did (docs/FOCUS.md rank 2); a click on Apply or Remove runs its own handler */
  const onPopoverBlur = (e: ReactFocusEvent<HTMLDivElement>) => {
    const to = e.relatedTarget;
    if (to instanceof Node && popover.current?.contains(to)) return;
    window.setTimeout(() => {
      if (!linkOpenRef.current) return;
      const active = document.activeElement;
      if (active instanceof Node && popover.current?.contains(active)) return;
      applyLink();
    }, 0);
  };

  /* under the selection's box and inside the viewport (docs/archive/rounds/POLISH.md 2.6 item 70; audit-chrome
     item 22 read the bar at the page's corner): above the box only when the viewport ends first.
     Before the plate is drawn its size is the estimate and its offset parent the stage; the layout
     effect below reads both and places it again before the browser paints */
  const place = (height: number, width: number) => {
    const stage = element.closest('.ts-stagewrap')?.getBoundingClientRect();
    return popoverPlace({
      anchor: blockBox ?? box,
      k,
      width: plateFrame?.width ?? width,
      height: plateFrame?.height ?? height,
      origin: plateFrame ?? { left: stage?.left ?? 0, top: stage?.top ?? 0 },
      /* the stage cuts what stands past its edge, and a docked panel moves that edge in */
      view: {
        width: Math.min(window.innerWidth, stage?.right ?? window.innerWidth),
        height: window.innerHeight,
      },
    });
  };

  /* the drawn plate (the popover, else the chip): a frame that differs from the last one places
     it again; equal frames end the loop */
  useLayoutEffect(() => {
    const plate = popover.current ?? chip.current;
    if (plate === null) return;
    const parent = (plate.offsetParent ?? plate.parentElement)?.getBoundingClientRect();
    const next: PlateFrame = {
      width: plate.offsetWidth,
      height: plate.offsetHeight,
      left: parent?.left ?? 0,
      top: parent?.top ?? 0,
    };
    setPlateFrame((last) =>
      last !== null &&
      Math.abs(last.width - next.width) < 0.5 &&
      Math.abs(last.height - next.height) < 0.5 &&
      Math.abs(last.left - next.left) < 0.5 &&
      Math.abs(last.top - next.top) < 0.5
        ? last
        : next,
    );
  });

  if (linkOpen) {
    const shownText = linkText.length > 48 ? `${linkText.slice(0, 47)}\u2026` : linkText;
    return (
      <div
        ref={popover}
        className="ts-link-pop pt-float"
        role="dialog"
        aria-label="Link"
        data-control="popover.link"
        style={place(POPOVER_H, 560)}
        onBlur={onPopoverBlur}
        onKeyDown={onLinkKey}
      >
        <div className="ts-link-pop-head">
          <span className="ts-link-pop-label">Link</span>
          {shownText !== '' ? (
            <span className="ts-link-pop-text" data-control="popover.link.text">
              {shownText}
            </span>
          ) : null}
        </div>
        <div className="ts-link-pop-row">
          <input
            ref={linkField}
            className="pt-field ts-run-link"
            type="url"
            value={linkValue}
            placeholder="https://"
            aria-label="Link"
            data-tip="Link"
            data-control="popover.link.url"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setLinkValue(e.target.value);
              if (e.target.value !== '') setLinkSlide('');
            }}
          />
          {SlideSelect !== null ? (
            <SlideSelect
              className="ts-run-link-slide"
              value={linkSlide}
              placeholder="Slides in this presentation"
              options={[
                { options: SLIDE_LINK_POSITIONS },
                /* every slide under a heading of its own after the positions (DROPDOWNS.md 3.9) */
                {
                  heading: 'Slides',
                  options: slideTargets.map((slide, index) => ({
                    value: slide.id,
                    label: `${index + 1}. ${slide.title}`,
                  })),
                },
              ]}
              label="Slides in this presentation"
              control="popover.link.slide"
              onChange={(next) => {
                setLinkSlide(next);
                if (next !== '') setLinkValue('');
              }}
            />
          ) : null}
          <button
            type="button"
            className="ts-run-link-btn is-primary"
            data-control="popover.link.apply"
            data-tip="Apply"
            onClick={() => applyLink()}
          >
            Apply
          </button>
          <button
            type="button"
            className="ts-run-link-btn"
            data-control="popover.link.remove"
            data-tip="Remove"
            aria-disabled={linkExisting ? undefined : true}
            disabled={!linkExisting}
            onClick={() => applyLink(null)}
          >
            Remove
          </button>
        </div>
      </div>
    );
  }

  if (chipHref !== null) {
    const shownHref = chipHref.length > 56 ? `${chipHref.slice(0, 55)}\u2026` : chipHref;
    const style = place(32, 420);
    return (
      <div
        ref={chip}
        className="ts-link-chip pt-float"
        role="group"
        aria-label="Link"
        data-control="chip.link"
        style={style}
        onMouseDown={(e) => e.preventDefault()}
      >
        {/* the whole address is one click away (Change); no native title, which Tools >
            Preferences > Show tooltips could not turn off */}
        <span className="ts-link-chip-href" data-control="chip.link.href">
          {shownHref}
        </span>
        <button
          type="button"
          className="ts-run-link-btn"
          data-control="chip.link.change"
          data-tip="Change"
          onClick={() => openLink()}
        >
          Change
        </button>
        <button
          type="button"
          className="ts-run-link-btn"
          data-control="chip.link.remove"
          data-tip="Remove"
          onClick={() => removeLinkAt(null)}
        >
          Remove
        </button>
      </div>
    );
  }

  return null;
}
