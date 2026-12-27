import { useMemo, useRef, useState } from 'react';

import type { DeckDocument } from '@turboslide/schema/deck';
import { slideBlocks, slideOrder } from '@turboslide/schema/deck';
import { plainText } from '@turboslide/schema/text';

import { Dialog, DialogCheck } from '../Dialog';
import { useEditorShell } from '../editor-shell-context';
import { Icon } from '../icons';
import { useMountEffect } from '../lib/useMountEffect';
import { DIALOGS } from '../menus/strings';
import { tipProps } from '../Tooltip';

import './FindReplace.css';

/**
 * Edit > Find and replace: Find, Replace
 * with, Match case, Prev, Next, Replace, Replace all. The matches are counted over every visible
 * text of the deck and the count line reads "k of n" as the query is typed; Prev and Next step match by match, moving to its slide (view.goto)
 * and selecting the block that holds it; Replace runs `text.replaceAll` on the current slide
 * alone, Replace all over the deck, each one write.
 */

/** One match of the query: the slide, the block that holds it (a slide field's pseudo block on a title or statement slide, none for the notes) and its occurrence in that block. */
export type FindMatch = { slideId: string; blockId: string | null; index: number };

/**
 * Every match of the query over the deck in reading order: the count line reads "k of n" from it and Prev and Next step through
 * it, selecting the block that holds the match on its slide. A block's texts are read the way
 * `slideStrings` reads them; a notes match names no block.
 */
export function deckMatches(
  document: DeckDocument,
  order: ReadonlyArray<string>,
  find: string,
  matchCase: boolean,
): FindMatch[] {
  if (find === '') return [];
  const out: FindMatch[] = [];
  for (const slideId of order) {
    const slide = document.slides[slideId];
    if (slide === undefined) continue;
    const push = (blockId: string | null, strings: string[]) => {
      const count = countMatches(strings, find, matchCase);
      for (let index = 0; index < count; index += 1) out.push({ slideId, blockId, index });
    };
    if (slide.kind === 'title') {
      push('heading', [slide.heading]);
      push('lead', [slide.lead]);
    }
    if (slide.kind === 'statement') push('big', [slide.big]);
    for (const { block } of slideBlocks(slide)) push(block.id, blockStrings(block));
    if (slide.notes !== undefined) push(null, [slide.notes]);
  }
  return out;
}

/**
 * The matches of the query and their count per slide, from one walk of the deck: the count line,
 * Replace's state and Prev and Next all read it, so a keystroke in Find scans the deck once.
 */
export function findSummary(
  document: DeckDocument,
  order: ReadonlyArray<string>,
  find: string,
  matchCase: boolean,
): { matches: FindMatch[]; perSlide: ReadonlyMap<string, number> } {
  const matches = deckMatches(document, order, find, matchCase);
  const perSlide = new Map<string, number>();
  for (const match of matches) perSlide.set(match.slideId, (perSlide.get(match.slideId) ?? 0) + 1);
  return { matches, perSlide };
}

/** The plain strings inside one block, in the walk's order (every Text field, ids and assets left out). */
function blockStrings(block: unknown): string[] {
  const out: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === 'string') {
      out.push(plainText(value));
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (value !== null && typeof value === 'object') {
      for (const [key, each] of Object.entries(value as Record<string, unknown>)) {
        if (
          key === 'id' ||
          key === 'type' ||
          key === 'asset' ||
          key === 'assets' ||
          key === 'pos' ||
          key === 'ext' ||
          key === 'link' ||
          key === 'name' ||
          /* a picture's alt is not a text the replace writes (store-actions.ts textTargets: the
             fixed fields, the block texts, the notes), so it is not counted either; the features
             round's logo pictures carry alts naming the brand (the integrator, ship one) */
          key === 'alt'
        )
          continue;
        walk(each);
      }
    }
  };
  walk(block);
  return out;
}

/** The texts a slide shows, as plain strings: block texts, the title slide's fields, the notes. */
export function slideStrings(document: DeckDocument, slideId: string): string[] {
  const slide = document.slides[slideId];
  if (slide === undefined) return [];
  const out: string[] = [];
  if (slide.kind === 'title') out.push(slide.heading, slide.lead);
  if (slide.kind === 'statement') out.push(slide.big);
  /* the blocks' strings are blockStrings' (one walk, one list of the keys left out: Tailor's
     count reads this function while Find and replace reads the block one) */
  for (const { block } of slideBlocks(slide)) out.push(...blockStrings(block));
  if (slide.notes !== undefined) out.push(slide.notes);
  return out;
}

/** How many times `find` occurs in the slide's texts. */
export function countMatches(
  strings: ReadonlyArray<string>,
  find: string,
  matchCase: boolean,
): number {
  if (find === '') return 0;
  const needle = matchCase ? find : find.toLowerCase();
  let count = 0;
  for (const text of strings) {
    const hay = matchCase ? text : text.toLowerCase();
    let at = hay.indexOf(needle);
    while (at >= 0) {
      count += 1;
      at = hay.indexOf(needle, at + needle.length);
    }
  }
  return count;
}

export function FindReplaceDialog() {
  const shell = useEditorShell();
  const { input } = shell;
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const findField = useRef<HTMLInputElement>(null);
  const closeRef = useRef(shell.closeDialog);
  closeRef.current = shell.closeDialog;

  /* Cmd+Shift+H opened the dialog while a typed query once landed outside the field and Escape
     once did not close it: the field takes the focus
     itself a tick after the Dialog's own focus, and Escape closes the dialog from a document
     capture listener whatever holds the focus, beside the Dialog's onKeyDown */
  useMountEffect(() => {
    const timer = window.setTimeout(() => findField.current?.focus(), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeRef.current();
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey, true);
    };
  });

  const order = useMemo(() => slideOrder(input.document.deck), [input.document]);
  const { matches, perSlide } = useMemo(
    () => findSummary(input.document, order, find, matchCase),
    [input.document, order, find, matchCase],
  );
  const total = matches.length;
  /* the match the seller stands on: the first one on the current slide as the query is typed,
     then the one Prev and Next step to */
  const [stepped, setStepped] = useState<number | null>(null);
  const firstOnSlide = matches.findIndex((match) => match.slideId === input.slideId);
  const current =
    matches.length === 0
      ? -1
      : stepped !== null && stepped < matches.length
        ? stepped
        : firstOnSlide >= 0
          ? firstOnSlide
          : 0;

  /* the shell's input as it is now: a step selects the block once the stage stands on its slide,
     and the selection callback of the render that started the step names the slide before */
  const inputRef = useRef(input);
  inputRef.current = input;
  const go = (delta: 1 | -1) => {
    if (matches.length === 0) return;
    const next = (Math.max(0, current) + delta + matches.length) % matches.length;
    setStepped(next);
    const match = matches[next];
    if (match === undefined) return;
    void input.dispatch('view.goto', { slideId: match.slideId });
    /* the block that holds the match takes the selection, so the seller sees where it is */
    if (match.blockId === null) return;
    const blockId = match.blockId;
    const until = Date.now() + 1500;
    const select = () => {
      if (inputRef.current.slideId === match.slideId) {
        inputRef.current.onSelectBlock?.(blockId);
        return;
      }
      if (Date.now() < until) window.setTimeout(select, 60);
    };
    window.setTimeout(select, 60);
  };

  const run = (slideIds?: string[]) => {
    if (find === '') return;
    setError(null);
    input
      .dispatch('text.replaceAll', {
        find,
        replace,
        ...(matchCase ? { matchCase: true } : {}),
        ...(slideIds === undefined ? {} : { slideIds }),
        baseRevision: input.revision,
      })
      .then((result) => {
        const n = (result as { replacements?: number }).replacements ?? 0;
        setDone(`Replaced ${n} occurrence${n === 1 ? '' : 's'}`);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  };

  const findTip = tipProps({ name: DIALOGS.findReplace.find, doc: 'The words to look for' });
  const replaceTip = tipProps({
    name: DIALOGS.findReplace.replaceWith,
    doc: 'The words that take their place',
  });
  return (
    <Dialog
      title={DIALOGS.findReplace.title}
      onClose={shell.closeDialog}
      width={560}
      control="dialog.findReplace"
      footnote={
        find === ''
          ? undefined
          : `${total} match${total === 1 ? '' : 'es'} on ${perSlide.size} slide${perSlide.size === 1 ? '' : 's'}`
      }
      actions={[
        {
          label: DIALOGS.findReplace.replace,
          onClick: () => run([input.slideId]),
          disabled: find === '' || (perSlide.get(input.slideId) ?? 0) === 0,
          control: 'dialog.findReplace.replace',
          doc: 'Replaces the matches on this slide',
        },
        {
          label: DIALOGS.findReplace.replaceAll,
          primary: true,
          onClick: () => run(),
          disabled: total === 0,
          control: 'dialog.findReplace.replaceAll',
          doc: 'Replaces every match in the presentation and the notes',
        },
      ]}
    >
      <div className="ts-find-fields">
        <div className="pt-field is-hero ts-find-field">
          <input
            ref={findField}
            type="text"
            value={find}
            placeholder={DIALOGS.findReplace.find}
            autoFocus
            aria-label={DIALOGS.findReplace.find}
            data-control="dialog.findReplace.find"
            autoComplete="off"
            {...findTip}
            onChange={(event) => {
              setFind(event.target.value);
              setDone(null);
              setStepped(null);
            }}
            /* Enter in the query steps to the next match, as Google's dialog does; the Dialog's own
               Enter ran the primary action, Replace all, and an empty Replace field then erased every
               match (the product round's probe on the shortcut row) */
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              event.stopPropagation();
              go(1);
            }}
          />
          {find !== '' ? (
            <p className="ts-find-count" role="status" data-control="dialog.findReplace.count">
              {matches.length === 0 ? 'No matches' : `${current + 1} of ${matches.length}`}
            </p>
          ) : null}
        </div>
        <input
          className="pt-field is-hero"
          type="text"
          value={replace}
          placeholder={DIALOGS.findReplace.replaceWith}
          aria-label={DIALOGS.findReplace.replaceWith}
          data-control="dialog.findReplace.replace"
          autoComplete="off"
          {...replaceTip}
          onChange={(event) => setReplace(event.target.value)}
        />
        {/* after the two fields, so Tab goes from the words to find to the words that replace them */}
        <div className="ts-find-steps">
          <button
            type="button"
            className="pt-ib pt-icon"
            disabled={matches.length === 0}
            aria-label={DIALOGS.findReplace.prev}
            data-control="dialog.findReplace.prev"
            onClick={() => go(-1)}
            {...tipProps({ name: DIALOGS.findReplace.prev, doc: 'The previous match' })}
          >
            <Icon name="chevron-up" />
          </button>
          <button
            type="button"
            className="pt-ib pt-icon"
            disabled={matches.length === 0}
            aria-label={DIALOGS.findReplace.next}
            data-control="dialog.findReplace.next"
            onClick={() => go(1)}
            {...tipProps({ name: DIALOGS.findReplace.next, doc: 'The next match', key: 'Enter' })}
          >
            <Icon name="chevron-down" />
          </button>
        </div>
      </div>
      <div className="ts-find-foot">
        <DialogCheck
          label={DIALOGS.findReplace.matchCase}
          checked={matchCase}
          onChange={setMatchCase}
          control="dialog.findReplace.matchCase"
          doc="Upper and lower case count as different letters"
        />
        {done !== null ? (
          <p role="status" data-control="dialog.findReplace.result">
            {done}
          </p>
        ) : null}
      </div>
      {error !== null ? (
        <p className="ts-dialog-error" role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
