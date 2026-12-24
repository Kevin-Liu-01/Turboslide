import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { Block } from '@turboslide/schema/blocks';
import {
  fieldTypographyMutation,
  slideFieldFamily,
  slideFieldTypography,
} from '@turboslide/schema/field-typography';
import type { FontId } from '@turboslide/schema/fonts';
import { DEFAULT_FONT_ID, isFontId } from '@turboslide/schema/fonts';
import { slideFieldOf } from '@turboslide/schema/mutations';

import { fontRows } from '@turboslide/render/fonts';

import { MoreFontsDialog } from './dialogs/MoreFonts';
import { pseudoBlockOf } from './editor-shell';
import { useEditorShell } from './editor-shell-context';
import {
  FONT_CATEGORY_LABELS,
  FONT_PICKER,
  brandFamilies,
  controlLabel,
  familyLabel,
  familyOf,
  fixedFieldDoc,
  fixedFieldFamily,
  fixedFieldRole,
  flatRows,
  fontsStylesheetHref,
  groupRows,
  pushRecentFont,
  readRecentFonts,
  rowFamilyStack,
  takesFamily,
  typographyWithFamily,
  usedFamilies,
  writeRecentFonts,
} from './font-picker-model';
import type { FontGroup, FontRow } from './font-picker-model';
import { Icon } from './icons';
import { cn } from './lib/cn';
import { evaluate } from './menus/model';
import type { TailControl } from './menus/toolbar-tails';
import { controlTip } from './ToolbarHead';
import { tipProps } from './Tooltip';
import { usePlate, useStart } from './usePlate';

import './FontPicker.css';

/**
 * The Font dropdown: a button that reads the selected block's family and opens a plate with a
 * search field, the kit's two faces, the families this presentation uses, up to five recent ones,
 * the catalog by category with every name in its own face, and More fonts at the end. A pick
 * writes the block's typography through `block.set /typography` (the theme's face removes the
 * key), one revision, one Undo. A row's face loads when the row scrolls into view, as one
 * stylesheet link per family, so opening the plate costs nothing until a row shows.
 *
 * Ids: `<control>.search`, `<control>.group.<brand|used|recent|sans|serif|display|mono>`,
 * `<control>.row.<id>`, `<control>.clearRecent`, `<control>.more`.
 */

/** The catalog's rows, read once from the renderer's light table (the same rows `font.list` answers). */
let catalogRows: FontRow[] | null = null;

export function catalogFontRows(): FontRow[] {
  if (catalogRows === null)
    catalogRows = fontRows().filter((row): row is FontRow => isFontId(row.id));
  return catalogRows;
}

const linked = new Set<string>();

/**
 * Appends the stylesheet link of one family once per page (the plate's rows and the More fonts
 * list call it when a row shows). The document's own used families ride inside the rendered
 * slides (render slide.ts kitStyle); a row's link names one family for its label alone.
 */
export function ensureFontFaceLink(id: FontId, doc: Document = document): void {
  if (id === DEFAULT_FONT_ID || linked.has(id)) return;
  linked.add(id);
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = fontsStylesheetHref([id]);
  link.dataset.fontFace = id;
  doc.head.appendChild(link);
}

/** For the tests: forget which faces were linked. */
export function resetFontFaceLinks(): void {
  linked.clear();
}

/** The browser's store for the Recent group; null where none is at hand (a server render, a blocked store). */
function storageOf(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * A row's label in its own face: the family's stylesheet is linked when the row first scrolls
 * into view (an IntersectionObserver; at once where the browser has none), never before.
 */
export function FontRowLabel({ row, className }: { row: FontRow; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el === null || row.id === DEFAULT_FONT_ID) return;
    if (typeof IntersectionObserver === 'undefined') {
      ensureFontFaceLink(row.id);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        ensureFontFaceLink(row.id);
        observer.disconnect();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [row.id]);
  return (
    <span
      ref={ref}
      className={cn('ts-font-name', className)}
      style={{ fontFamily: rowFamilyStack(row) }}
      data-font={row.id}
    >
      {row.name}
    </span>
  );
}

export type FontListProps = {
  rows: readonly FontRow[];
  /** the kit's faces (the Brand group) */
  brand: readonly FontId[];
  /** the families the presentation uses (the second group) */
  used: readonly FontId[];
  /** the faces this browser picked lately (the Recent group, after Used) */
  recent?: readonly FontId[];
  /** Clear recent at the Recent group's foot */
  onClearRecent?: () => void;
  /** the family shown as picked; null for the theme's face */
  picked: FontId | null;
  onPick: (id: FontId | null) => void;
  /** the search query; the caller owns the field */
  query?: string;
  autoFocus?: boolean;
  control: string;
  /** More fonts at the end of the list */
  onMore?: () => void;
};

/**
 * The grouped list (the dropdown's body and the Brand kit panel's Fonts controls): a `listbox`
 * of `option` rows the arrows walk, Enter and Space pick, Home and End jump.
 */
export function FontList({
  rows,
  brand,
  used,
  recent = [],
  onClearRecent,
  picked,
  onPick,
  query = '',
  autoFocus = false,
  control,
  onMore,
}: FontListProps) {
  const root = useRef<HTMLDivElement>(null);
  const groups = useMemo(
    () => groupRows(rows, used, query, brand, recent),
    [rows, used, query, brand, recent],
  );
  const flat = useMemo(() => flatRows(groups), [groups]);
  const moreShown = onMore !== undefined && query.trim() === '';
  type Walked = { group: FontGroup['id']; row: FontRow } | 'more';
  const walk: Walked[] = useMemo(
    () => [...flat, ...(moreShown ? (['more'] as const) : [])],
    [flat, moreShown],
  );
  const [index, setIndex] = useState(() => {
    const at = walk.findIndex(
      (entry) => entry !== 'more' && entry.row.id === (picked ?? DEFAULT_FONT_ID),
    );
    return Math.max(0, at);
  });
  useEffect(() => {
    if (autoFocus) root.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (index >= walk.length) setIndex(Math.max(0, walk.length - 1));
  }, [index, walk.length]);
  const active = walk[Math.min(index, walk.length - 1)];
  const activeId = (entry: Walked | undefined): string =>
    entry === undefined
      ? ''
      : entry === 'more'
        ? `${control}-more`
        : `${control}-${entry.group}-${entry.row.id}`;
  const choose = (entry: Walked | undefined): void => {
    if (entry === undefined) return;
    if (entry === 'more') onMore?.();
    else onPick(entry.row.id === DEFAULT_FONT_ID ? null : entry.row.id);
  };
  const onKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let next = index;
    if (event.key === 'ArrowDown') next = Math.min(walk.length - 1, index + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = walk.length - 1;
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      choose(active);
      return;
    } else return;
    event.preventDefault();
    event.stopPropagation();
    setIndex(next);
    const target = root.current?.querySelector<HTMLElement>(`[id="${activeId(walk[next])}"]`);
    if (target !== null && target !== undefined && typeof target.scrollIntoView === 'function')
      target.scrollIntoView({ block: 'nearest' });
  };
  const { onMouseEnter: moreEnter, ...moreTip } = tipProps({
    name: FONT_PICKER.moreFonts,
    doc: FONT_PICKER.moreFontsDoc,
  });
  let walked = -1;
  const rowNode = (row: FontRow, group: FontGroup['id']) => {
    walked += 1;
    const at = walked;
    const isPicked = (picked ?? DEFAULT_FONT_ID) === row.id;
    const entry: Walked = { group, row };
    /* the tooltip names the face and its category; the licence stays in More fonts */
    const { onMouseEnter: rowEnter, ...rowTip } = tipProps({
      name: row.name,
      doc: `${FONT_CATEGORY_LABELS[row.category]}; Enter picks it`,
    });
    return (
      <div
        key={`${group}:${row.id}`}
        id={activeId(entry)}
        role="option"
        aria-selected={isPicked}
        className={cn('ts-font-row', at === index && 'is-active', isPicked && 'is-picked')}
        // the row carries the face as well as its label, so a reader of the row's computed
        // family sees the face and not the chrome's
        style={{ fontFamily: rowFamilyStack(row) }}
        data-control={`${control}.row.${row.id}`}
        data-font={row.id}
        data-group={group}
        {...rowTip}
        onMouseEnter={(event) => {
          rowEnter(event);
          setIndex(at);
        }}
        onClick={() => choose(entry)}
      >
        <span className="ts-font-check" aria-hidden="true">
          {isPicked ? <Icon name="check" size={14} /> : null}
        </span>
        <FontRowLabel row={row} />
      </div>
    );
  };
  return (
    <div
      ref={root}
      className="ts-font-list pt-scroll"
      role="listbox"
      aria-label={FONT_PICKER.control}
      aria-activedescendant={activeId(active)}
      tabIndex={0}
      data-control={`${control}.list`}
      data-rows={flat.length}
      onKeyDown={onKey}
    >
      {groups.map((group) => (
        <div
          key={group.id}
          className="ts-font-group"
          role="group"
          aria-label={group.title}
          data-control={`${control}.group.${group.id}`}
        >
          <h4 className="ts-picker-title">{group.title}</h4>
          {group.rows.map((row) => rowNode(row, group.id))}
          {group.id === 'recent' && onClearRecent !== undefined ? (
            <button
              type="button"
              className="pt-ib is-text ts-font-clear"
              data-control={`${control}.clearRecent`}
              onClick={onClearRecent}
              {...tipProps({ name: FONT_PICKER.clearRecent, doc: FONT_PICKER.clearRecentDoc })}
            >
              {FONT_PICKER.clearRecent}
            </button>
          ) : null}
        </div>
      ))}
      {flat.length === 0 ? <p className="ts-font-empty">{FONT_PICKER.noMatch}</p> : null}
      {moreShown ? (
        <>
          <div
            id={`${control}-more`}
            role="option"
            aria-selected={false}
            className={cn('ts-font-row ts-font-more', active === 'more' && 'is-active')}
            data-control={`${control}.more`}
            {...moreTip}
            onClick={onMore}
            onMouseEnter={(event) => {
              moreEnter(event);
              setIndex(walk.length - 1);
            }}
          >
            <span className="ts-font-check" aria-hidden="true" />
            <span className="ts-font-name">{FONT_PICKER.moreFonts}</span>
          </div>
        </>
      ) : null}
    </div>
  );
}

export type FontPickerPlateProps = {
  anchor: HTMLElement;
  rows: readonly FontRow[] | null;
  brand: readonly FontId[];
  used: readonly FontId[];
  picked: FontId | null;
  onPick: (id: FontId | null) => void;
  onClose: () => void;
  control: string;
  /** the rows failed to load */
  error?: string | null;
};

/**
 * The plate under a Font control: the search field, the grouped list, More fonts. Esc and a
 * click outside close it and return focus to the control.
 */
export function FontPickerPlate({
  anchor,
  rows,
  brand,
  used,
  picked,
  onPick,
  onClose,
  control,
  error = null,
}: FontPickerPlateProps) {
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(false);
  /* the Recent group: read on open, written on every pick, per browser */
  const [recent, setRecent] = useState<FontId[]>(() => readRecentFonts(storageOf()));
  /* in the popover layer under its control, following it while the panel scrolls; the search field
     takes the focus as the plate mounts, so it stands under the control until placed */
  const start = useStart(anchor);
  usePlate(root, { layer: 'popover', anchor, side: 'below', gap: 6, open: !more });
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (!(event.target instanceof Node)) return;
      if (root.current?.contains(event.target) || anchor.contains(event.target)) return;
      // the dialog over the plate is its own layer
      if (more) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [anchor, more, onClose]);
  const pick = (id: FontId | null) => {
    /* written before the plate closes: a state updater would never run on the unmounted plate,
       and the store write lives in the push */
    setRecent(pushRecentFont(recent, id, storageOf()));
    onPick(id);
    onClose();
    anchor.focus();
  };
  const clearRecent = () => {
    writeRecentFonts([], storageOf());
    setRecent([]);
  };
  return (
    <>
      <div
        ref={root}
        // the plate steps aside while More fonts is open (is-aside: display none, since the
        // plate's own display rule would beat the hidden attribute): the dialog is the one layer
        // a click reaches, and the plate returns with the list focused when the dialog closes
        className={cn('ts-plate-anchored pt-float ts-chrome ts-font-plate', more && 'is-aside')}
        role="dialog"
        aria-label={FONT_PICKER.control}
        style={start}
        data-control={`${control}.plate`}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
            anchor.focus();
          }
        }}
      >
        <input
          className="pt-field ts-font-search"
          type="search"
          value={query}
          placeholder={FONT_PICKER.search}
          aria-label={FONT_PICKER.search}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          data-control={`${control}.search`}
          {...tipProps({ name: FONT_PICKER.search, doc: FONT_PICKER.searchDoc })}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              root.current?.querySelector<HTMLElement>('.ts-font-list')?.focus();
            }
          }}
        />
        {rows === null ? (
          <p className="ts-font-empty" data-control={`${control}.loading`}>
            {error ?? '…'}
          </p>
        ) : (
          <FontList
            rows={rows}
            brand={brand}
            used={used}
            recent={recent}
            onClearRecent={clearRecent}
            picked={picked}
            query={query}
            onPick={pick}
            control={control}
            onMore={() => setMore(true)}
          />
        )}
      </div>
      {more && rows !== null ? (
        <MoreFontsDialog
          rows={rows}
          used={[...brand, ...used.filter((id) => !brand.includes(id))]}
          picked={picked}
          onPick={(id) => {
            setMore(false);
            pick(id);
          }}
          onClose={() => {
            setMore(false);
            root.current?.querySelector<HTMLElement>('.ts-font-list')?.focus();
          }}
        />
      ) : null}
    </>
  );
}

export type FontDropdownProps = {
  /** the control id; the plate's ids hang off it */
  control: string;
  label: string;
  doc: string;
  /** the family shown; null for the theme's face */
  value: FontId | null;
  onPick: (id: FontId | null) => void;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
};

/**
 * A Font dropdown anywhere in the chrome: the family name with a chevron, the plate on a click.
 * The toolbar's control (`FontField`) and the Brand kit panel's Display and Text controls use it.
 */
export function FontDropdown({
  control,
  label,
  doc,
  value,
  onPick,
  disabled = false,
  disabledReason,
  className,
}: FontDropdownProps) {
  const shell = useEditorShell();
  const { input } = shell;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const rows = catalogFontRows();
  const error = null;
  const used = useMemo(() => usedFamilies(input.document), [input.document]);
  const brand = useMemo(
    () => brandFamilies(input.document.deck.brand),
    [input.document.deck.brand],
  );
  return (
    <span className={cn('ts-tb-slot ts-font-slot', disabled && 'is-disabled', className)}>
      <button
        ref={button}
        type="button"
        className={cn('pt-ib ts-tb is-text has-chevron ts-font-control', open && 'is-on')}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-disabled={disabled ? true : undefined}
        data-control={control}
        data-status="now"
        data-font={value ?? 'theme'}
        onClick={() => {
          if (!disabled) setOpen((on) => !on);
        }}
        {...tipProps({
          name: label,
          doc: disabled && disabledReason !== undefined ? disabledReason : doc,
        })}
      >
        <span className="pt-lb ts-font-label">{familyLabel(value ?? DEFAULT_FONT_ID, rows)}</span>
        <Icon name="chevron-down" />
      </button>
      {open && button.current !== null ? (
        <FontPickerPlate
          anchor={button.current}
          rows={rows}
          error={error}
          brand={brand}
          used={used}
          picked={value}
          onPick={onPick}
          onClose={() => setOpen(false)}
          control={control}
        />
      ) : null}
    </span>
  );
}

/**
 * The toolbar's Font control (ToolbarTail.tsx renders it for `op: 'font'`): the selected block's
 * family with a chevron, or the family as a read only value. A fixed field of a slide (the
 * cover's heading and lead, a statement's big line) has no block of its own: it reads its own
 * family when set and the kit's face for its role otherwise, and a pick writes the field's record
 * on the slide (`slide.update` carrying one `slide.set /typography/<field>`). A picture's plate
 * and photograph carry no text, so on them the control is disabled and its tooltip says where the
 * kit's face is set.
 */
export function FontField({
  control,
  block,
  readOnly = false,
}: {
  control: TailControl;
  block: Block | undefined;
  readOnly?: boolean;
}) {
  const shell = useEditorShell();
  const { input } = shell;
  /* the fixed field under the selection, when the tail has no block for it */
  const slide = input.document.slides[input.slideId];
  const fixed =
    block === undefined && slide !== undefined && input.selection?.blockId !== undefined
      ? pseudoBlockOf(slide, input.selection.blockId)
      : undefined;
  /* the text fields take a face of their own; the plate and the photograph do not */
  const field = fixed !== undefined && slide !== undefined ? slideFieldOf(slide, fixed.id) : null;
  const takes = takesFamily(block) || field !== null;
  const enabled = control.status === 'now' && evaluate(control.enabled, shell.menuContext) && takes;
  const role = fixed === undefined ? null : fixedFieldRole(fixed);
  const tip = controlTip(
    {
      ...control,
      ...(block !== undefined && !takes
        ? { disabledReason: FONT_PICKER.tableDoc }
        : role !== null && field === null
          ? { disabledReason: fixedFieldDoc(role) }
          : {}),
    },
    shell.platform,
    enabled,
  );
  const kitFamily = role !== null ? fixedFieldFamily(input.document.deck.brand, role) : null;
  const family =
    field !== null && slide !== undefined
      ? (slideFieldFamily(slide, field) ?? kitFamily)
      : role !== null
        ? kitFamily
        : familyOf(block);
  const apply = (next: FontId | null) => {
    if (field !== null && slide !== undefined) {
      const current = (slideFieldTypography(slide, field) ?? {}) as Record<string, unknown>;
      const mutation = fieldTypographyMutation(slide, field, typographyWithFamily(current, next));
      if (mutation === null) return;
      input
        .dispatch('slide.update', {
          slideId: slide.id,
          baseRevision: input.revision,
          mutations: [mutation],
        })
        .catch((failure: unknown) =>
          shell.say(failure instanceof Error ? failure.message : String(failure)),
        );
      return;
    }
    if (block === undefined) return;
    const typography =
      'typography' in block && typeof block.typography === 'object' && block.typography !== null
        ? (block.typography as Record<string, unknown>)
        : {};
    input
      .dispatch('block.set', {
        slideId: input.slideId,
        blockId: block.id,
        path: '/typography',
        value: typographyWithFamily(typography, next),
        baseRevision: input.revision,
      })
      .catch((failure: unknown) =>
        shell.say(failure instanceof Error ? failure.message : String(failure)),
      );
  };
  if (readOnly)
    return (
      <span className="ts-tb-slot ts-font-slot is-readonly">
        <span
          className="pt-ib ts-tb is-text ts-font-control is-readonly"
          data-control={control.control}
          data-status="now"
          data-font={family ?? 'theme'}
          aria-disabled="true"
          {...tipProps(tip)}
        >
          <span className="pt-lb ts-font-label">
            {role !== null ? familyLabel(family ?? DEFAULT_FONT_ID) : controlLabel(block)}
          </span>
        </span>
      </span>
    );
  return (
    <FontDropdown
      control={control.control}
      label={tip.name}
      doc={tip.doc ?? FONT_PICKER.doc}
      value={family}
      onPick={apply}
      disabled={!enabled}
      {...(tip.doc !== undefined ? { disabledReason: tip.doc } : {})}
    />
  );
}
