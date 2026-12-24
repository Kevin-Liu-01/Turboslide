import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { Block, PlainBlock } from '@turboslide/schema/blocks';
import { STROKE_WIDTHS, SHOT_FRAME_WEIGHTS } from '@turboslide/schema/blocks';
import {
  CHART_KINDS,
  CHART_KIND_LABELS,
  CHART_LEGENDS,
  CHART_NUMBER_FORMATS,
} from '@turboslide/schema/blocks/chart';
import type { ChartBlock } from '@turboslide/schema/blocks/chart';
import type { TableBlock } from '@turboslide/schema/blocks/table';
import { TABLE_SIZES } from '@turboslide/schema/blocks/table';
import { isLineKind } from '@turboslide/schema/shapes';
import type { Dash } from '@turboslide/schema/shapes';
import type { Color } from '@turboslide/schema/color';
import { headingBlockSchema } from '@turboslide/schema/blocks';
import { BULLET_PRESETS, NUMBER_PRESETS, marksOfRange, plainLength } from '@turboslide/schema/text';
import { TYPE_LADDER } from '@turboslide/schema/typography';
import { SESSION_PARK_ATTRIBUTE } from '@turboslide/viewer/InlineText';

import { arrangeTools, useLook } from './customize';
import {
  dashPlan,
  factsOf,
  lineEndPlan,
  listPlan,
  memberWritePlan,
  menuActionPlan,
  PLAIN_SIZE_LADDER,
  pseudoBlockOf,
  selectedBlock,
  selectedBlocks,
  selectionMarks,
  shapePickPlan,
  SPACING_STEPS,
  stepLadder,
  stepPlainSize,
  tailKindOf as tailOfSelection,
  pictureTargetOf,
  textAt,
  textPathOf,
  textStylePlan,
} from './editor-shell';
import type { ActionPlan, ActionRefusal, EditorShellInput } from './editor-shell';
import { useEditorShell } from './editor-shell-context';
import { Icon } from './icons';
import { cn } from './lib/cn';
import { useMountEffect } from './lib/useMountEffect';
import { Menu } from './Menu';
import { evaluate, isPresent, itemById, presentControls, visibleItems } from './menus/model';
import type { MenuContext, MenuItem } from './menus/model';
import { HIDE_MENUS_CONTROL, TOOLBAR_TAIL_END, tailEditable, tailFor } from './menus/toolbar-tails';
import { FORMAT, PRESENCE } from './menus/strings';
import { tooltipKey } from './menus/chords';
import type { TailControl, TailKind, TailOp } from './menus/toolbar-tails';
import { FontField } from './FontPicker';
import { ColorPlate } from './pickers/ColorPlate';
import { DashList } from './pickers/DashList';
import { LineEndPicker } from './pickers/LineEndPicker';
import { ShapePicker } from './pickers/ShapePicker';
import { chartTailPlan, chartWriteInput } from './chart-tools';
import { tablePlan, tableWriteInput } from './table-tools';
import { ToolbarButton, ToolbarDivider, controlTip } from './ToolbarHead';
import { tipProps } from './Tooltip';
import { usePlate, useStart } from './usePlate';

/**
 * The toolbar's contextual tail (gslides-parity SPEC 3.1 rows 8 to 18, 3.2 to 3.8; SPEC-2 4.2;
 * R02 section 4): the controls after the first divider, replaced by the family of the selection
 * (a text block, a shape, a picture, a line, a table cell, a chart, a group, another block). Each
 * control is drawn from `menus/toolbar-tails.ts` by the shared `ToolbarButton`; a control with an
 * `item` runs the menu item, one with an `arrow` opens that item's submenu as a dropdown under the
 * button (a list of rows, or the item's dynamic plate: the layout grid, a preset grid, the shape
 * picker), one with an `op` opens the plate this file draws (the colour plate, a list of weights,
 * the alignments with Justify and the vertical alignments, the spacing steps, the dash list, the
 * line decoration grid, the shape picker, the chart dropdowns) or edits the size field. A colour,
 * border or dash op on a group selection writes every member that has the field in one write
 * (SPEC-2 0.102); on word art Border color and Border weight write the outline (0.62); on a table
 * Fill color writes the selected cells through the table plans. The tail measures its controls
 * against the bar on every selection change and on every resize and folds the ones that do not
 * fit into one More button whose menu lists them with their labels, at any window width
 * (docs/archive/rounds/PRODUCT.md 3.4; the fixed fold at 1100 px left with the product round: with a shape
 * selected the tail ended at x 1525 in a 1440 px bar and Format options was cut to "Format
 * optio", audit-interface section 6). The fold order is Clear formatting, the indent pair, the
 * list buttons, Highlight color, then the fill and border group, then the rest from the right
 * end; Format options never folds, and the pointer toggle and the Hide the menus chevron stand
 * outside the fold at the far right. Nothing wraps. The pressed state of Bold, Italic and
 * Underline follows the marks under the caret or the selection (3.1; audit-interface 14).
 */
export { tailOfSelection as tailKindOf };

/** True once the heading block's schema accepts `/color` (build/b5.md request); read from the schema, never assumed. */
const HEADING_TAKES_COLOR = 'color' in headingBlockSchema.shape;

/**
 * The fold order (3.4): the lower the number, the sooner the control leaves the bar for More; a
 * control not named here folds after these, from the right end of the tail; Format options never.
 */
export const FOLD_ORDER: Readonly<Record<string, number>> = {
  'toolbar.clearFormatting': 1,
  'toolbar.decreaseIndent': 2,
  'toolbar.increaseIndent': 2,
  'toolbar.bulletedList': 3,
  'toolbar.numberedList': 3,
  'toolbar.highlightColor': 4,
  'toolbar.fillColor': 5,
  'toolbar.borderColor': 5,
  'toolbar.borderWeight': 5,
  'toolbar.borderDash': 5,
};

/** The controls that stay in the bar whatever the width (3.4). */
export const NEVER_FOLDS: ReadonlySet<string> = new Set(['toolbar.formatOptions']);

const FOLD_LAST = 6;

/** The gap between two slots of the pill (EditorToolbar.css). */
export const TAIL_GAP_PX = 2;

/** The width of the More button at the Comfortable size. */
export const MORE_BUTTON_PX = 40;

/** The pill's own ends (EditorToolbar.css). */
const PILL_PAD_PX = 8;

/**
 * Which controls fold into More so the rest fit `available` px (the tail's room after the pointer
 * toggle and the Hide the menus chevron): none when every control fits; else the controls in fold
 * order until what stays, plus the More button, fits. Pure, so the order is testable; a control
 * with no measured width (0) counts as taking no room.
 */
export function foldPlan(
  controls: ReadonlyArray<{ id: string; width: number }>,
  available: number,
): Set<string> {
  const folded = new Set<string>();
  const total = (ids: ReadonlySet<string>): number => {
    const kept = controls.filter((control) => !ids.has(control.id));
    const widths = kept.reduce((sum, control) => sum + control.width, 0);
    const gaps = Math.max(0, kept.length - 1) * TAIL_GAP_PX;
    const more = ids.size > 0 ? MORE_BUTTON_PX + TAIL_GAP_PX : 0;
    return widths + gaps + more;
  };
  if (total(folded) <= available) return folded;
  const order = controls
    .map((control, index) => ({ control, index }))
    .filter(({ control }) => !NEVER_FOLDS.has(control.id))
    .sort((a, b) => {
      const pa = FOLD_ORDER[a.control.id] ?? FOLD_LAST;
      const pb = FOLD_ORDER[b.control.id] ?? FOLD_LAST;
      if (pa !== pb) return pa - pb;
      return b.index - a.index;
    });
  for (const { control } of order) {
    folded.add(control.id);
    if (total(folded) <= available) break;
  }
  return folded;
}

type Plate =
  | { kind: 'menu'; items: ReadonlyArray<MenuItem>; label: string; control: TailControl }
  | { kind: 'swatches'; op: TailOp; control: TailControl }
  | { kind: 'list'; op: TailOp; control: TailControl; options: ReadonlyArray<ListOption> }
  | { kind: 'picker'; op: TailOp; control: TailControl; node: ReactNode }
  | { kind: 'dynamic'; control: TailControl; item: MenuItem };

type ListOption = { id: string; label: string; value: unknown; checked?: boolean; doc?: string };

const ALIGN_ITEMS = [
  'format.alignIndent.left',
  'format.alignIndent.center',
  'format.alignIndent.right',
  'format.alignIndent.justified',
];
const SPACING_ITEMS = [
  'format.spacing.single',
  'format.spacing.1_15',
  'format.spacing.1_5',
  'format.spacing.double',
];

const LEGEND_LABELS: Readonly<Record<string, string>> = {
  none: 'None',
  right: 'Right',
  bottom: 'Bottom',
  top: 'Top',
  left: 'Left',
};
const NUMBER_FORMAT_LABELS: Readonly<Record<string, string>> = {
  plain: 'Plain',
  thousands: 'Thousands',
  percent: 'Percent',
  currency: 'Currency',
};

/** A typography field of the selected block, or undefined. */
function typography(block: Block | undefined): Record<string, unknown> {
  return block !== undefined &&
    'typography' in block &&
    typeof block.typography === 'object' &&
    block.typography !== null
    ? { ...(block.typography as Record<string, unknown>) }
    : {};
}

function colorOf(value: unknown): Color | undefined {
  return typeof value === 'string' ? (value as Color) : undefined;
}

/** The size the Font size field shows: the override, else the block's ladder step. */
export function shownSize(block: Block | undefined): number | null {
  if (block === undefined) return null;
  const size = typography(block).size;
  if (typeof size === 'number') return size;
  /* the theme's sizes (sheet.css: h1 88, .big 72, h2 and the mood plate's title 44), the ones
     editor-shell's currentSize steps from */
  if (block.type === 'heading') return block.level === 'h1' ? 88 : block.level === 'big' ? 72 : 44;
  if (block.type === 'paragraph')
    return block.role === 'lead' ? 26 : block.role === 'cap' ? 17 : 20;
  if (block.type === 'table') return (block as TableBlock).size ?? 20;
  /* a list (a `plain` block) keeps its size at `/size` on the ladder 20, 22, 24 (editor-shell
     PLAIN_SIZE_LADDER); the field read null for it and a typed size wrote `/typography`, which the
     schema refused ("Unknown field typography"; the return round's walk, text.fontsize.type-one-undo
     on a box the list rows had converted) */
  if (block.type === 'plain') return (block as PlainBlock).size ?? 20;
  if (block.type === 'text' || block.type === 'box' || block.type === 'shape') return 20;
  return null;
}

/**
 * The size mark the selected range carries, read from the document's text (docs/archive/rounds/POLISH.md 2.3
 * item 16; VERIFICATION.md "Polish round, pass 1" finding 10: "Acme" selected, the tail's "+"
 * wrote a 22 px mark on the run and the field kept reading the block's 20). The document is read
 * rather than the session's caret report, which lags a mark write by a render. A collapsed caret
 * and a selection whose runs disagree read nothing, so the field falls back to the block's size,
 * which is also what `apply()` writes for them.
 */
export function selectedRunSize(
  block: Block | undefined,
  selection: EditorShellInput['selection'],
): number | undefined {
  if (block === undefined || selection?.text !== true || selection.range === undefined)
    return undefined;
  const [from, to] = selection.range;
  if (from === to) return undefined;
  const path = textPathOf(block, selection);
  if (path === null) return undefined;
  const text = textAt(block, path);
  if (text === undefined) return undefined;
  const length = plainLength(text);
  const range: [number, number] = [
    Math.max(0, Math.min(from, length)),
    Math.max(0, Math.min(to, length)),
  ];
  if (range[0] >= range[1]) return undefined;
  return marksOfRange(text, range).size;
}

/** The nearest ladder step to a typed size (SPEC 3.2 row 13). */
export function nearestStep(size: number): number {
  let best: number = TYPE_LADDER[0];
  for (const step of TYPE_LADDER) if (Math.abs(step - size) < Math.abs(best - size)) best = step;
  return best;
}

/** True for a positioned box, shape or text box, where Top, Middle and Bottom write `valign` (SPEC-2 2.2.18). */
export function takesValign(block: Block | undefined): boolean {
  if (block === undefined) return false;
  if (block.type === 'table') return true;
  return (
    block.pos !== undefined &&
    (block.type === 'box' ||
      block.type === 'text' ||
      (block.type === 'shape' && !isLineKind(block.shape)))
  );
}

/** The controls with an `arrow` to a row the context does not draw read as plain buttons. */
function withPresentArrows(
  controls: ReadonlyArray<TailControl>,
  context: Parameters<typeof isPresent>[1],
): TailControl[] {
  return controls.map((control) => {
    if (control.arrow === undefined || isPresent(itemById(control.arrow), context)) return control;
    const { arrow: _parked, ...rest } = control;
    return rest;
  });
}

/** The two list buttons of the text tail: the button applies the first preset, the arrow picks another (docs/FOCUS.md section 5, rank 9). */
function listButtonOf(
  control: TailControl,
): { marker: 'bullet' | 'number'; preset: string } | null {
  if (control.control === 'toolbar.bulletedList')
    return { marker: 'bullet', preset: BULLET_PRESETS[0] ?? 'disc' };
  if (control.control === 'toolbar.numberedList')
    return { marker: 'number', preset: NUMBER_PRESETS[0] ?? 'decimal' };
  return null;
}

/**
 * True when the selected picture draws a vector asset (docs/archive/rounds/VECTOR.md 4.4): the shell's context
 * carries `selection.vector` from the asset's `vectorOf` (vector/build/b1.md R1.4, R2); read
 * through a widened type so this file typechecks before and after the fact lands, and false
 * while the context has no such fact, which is what production does today.
 */
export function vectorPictureSelected(context: MenuContext): boolean {
  const selection: MenuContext['selection'] & { vector?: boolean } = context.selection;
  return selection.vector === true;
}

export function ToolbarTail() {
  const shell = useEditorShell();
  const { input, menuContext } = shell;
  const slide = input.document.slides[input.slideId];
  const block = selectedBlock(slide, input.selection);
  /* the title slide's fields are pseudo blocks the menus see (editor-shell `pseudoBlockOf`): the
     size field reads their heading's size (docs/archive/rounds/POLISH.md 2.3 item 22; the box read empty while
     a title or a subtitle was edited) */
  const sizeBlock =
    block ??
    (slide !== undefined && input.selection?.blockId !== undefined
      ? pseudoBlockOf(slide, input.selection.blockId)
      : undefined);
  const members = selectedBlocks(slide, input.selection);
  /* a text block with an outline is word art: the shape tail's fill and border controls lead its
     text tail (docs/archive/rounds/OBJECTS.md 4.2 item 4; toolbar-tails.ts WORDART_TAIL) */
  const base: TailKind = tailOfSelection(slide, input.selection);
  const kind: TailKind =
    base === 'text' && block?.type === 'text' && block.outline !== undefined ? 'wordart' : base;
  const many = kind === 'group' || members.length > 1;
  /* a parked control leaves the tail, and the More button's list, while Tools > Advanced tools is
     off (docs/FOCUS.md 3.1, 3.3); `toolbar.font` stays as a disabled `now` control. A tail parked
     whole (a chart, a table cell, a group) falls back to the default tail, so the bar is never
     empty while a parked block is selected; a control whose arrow opens a parked row (Crop image
     and Mask image) keeps its button and loses the arrow. */
  /* the tail reads the mode (docs/archive/rounds/POLISH.md 2.6 item 58; audit-pages item 6, audit-chrome item
     27): a reader at /edit and Commenting mode get no write control, since every tail control
     writes; the tail's end (the pointer toggle, Hide the menus) and the head's view controls stay */
  const canEdit = tailEditable(menuContext);
  const look = useLook();
  const controls = canEdit
    ? arrangeTools(
        withPresentArrows(
          presentControls(tailFor(kind), menuContext).length > 0 || kind === 'default'
            ? presentControls(tailFor(kind), menuContext)
            : presentControls(tailFor('default'), menuContext),
          menuContext,
        ),
        look,
      )
    : [];
  const [plate, setPlate] = useState<{ anchor: HTMLElement; plate: Plate } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  /* the tail is as wide as the stage and holds a pill as wide as its controls */
  const tailRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  /* the fold (3.4): the ids in More, measured against the bar; the widths every control had while
     visible, so a folded control is never measured at zero and a resize can unfold it */
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const widths = useRef(new Map<string, number>());
  const [resizeTick, setResizeTick] = useState(0);
  const controlIds = controls.map((control) => control.control).join('|');
  /* the bar and each of its children are observed, so a slot whose width changes with its value
     (a font name, a size) measures again without a measure on every render */
  const observer = useRef<ResizeObserver | null>(null);
  const observed = useRef(new WeakSet<Element>());
  const observeChildren = (el: HTMLElement) => {
    const watch = observer.current;
    if (watch === null) return;
    for (const child of el.children) {
      if (observed.current.has(child)) continue;
      observed.current.add(child);
      watch.observe(child);
    }
  };

  useMountEffect(() => {
    const el = tailRef.current;
    if (!el) return undefined;
    const bump = () => setResizeTick((tick) => tick + 1);
    if (typeof ResizeObserver !== 'undefined') {
      observer.current = new ResizeObserver(bump);
      observer.current.observe(el);
      if (pillRef.current) observeChildren(pillRef.current);
    }
    window.addEventListener('resize', bump);
    return () => {
      observer.current?.disconnect();
      observer.current = null;
      observed.current = new WeakSet();
      window.removeEventListener('resize', bump);
    };
  });

  /* measured before paint when the controls change and when the bar or a slot changes size (the
     observer's tick): the slots' widths, the room the tail's end leaves, then the plan; a control
     the plan folds leaves the row with its divider. Not on every render: the editor renders the
     bar once per keystroke, and each measure read every slot's layout */
  useLayoutEffect(() => {
    const el = tailRef.current;
    const pill = pillRef.current;
    if (!el || !pill) return;
    observeChildren(pill);
    const slots = [...pill.querySelectorAll<HTMLElement>(':scope > [data-slot]')];
    let unknown = false;
    for (const slot of slots) {
      const id = slot.dataset.slot ?? '';
      if (slot.offsetWidth > 0) widths.current.set(id, slot.offsetWidth);
      else if (!widths.current.has(id)) unknown = true;
    }
    if (unknown) {
      /* a folded control with no remembered width: unfold everything once so it is measured */
      if (folded.size > 0) setFolded(new Set());
      return;
    }
    const end = [
      ...pill.querySelectorAll<HTMLElement>(':scope > .ts-tb-end, :scope > .ts-tb-hide'),
    ];
    const endWidth = end.reduce((sum, each) => sum + each.offsetWidth + TAIL_GAP_PX, 0);
    const available = el.clientWidth - PILL_PAD_PX - endWidth;
    const ids = controlIds === '' ? [] : controlIds.split('|');
    const plan = foldPlan(
      ids.map((id) => ({ id, width: widths.current.get(id) ?? 0 })),
      available,
    );
    const same = plan.size === folded.size && [...plan].every((id) => folded.has(id));
    if (!same) setFolded(plan);
    // observeChildren reads refs alone
  }, [controlIds, folded, resizeTick]);

  /* a change of selection closes any open plate */
  useEffect(() => {
    setPlate(null);
  }, [kind, input.selection?.blockId]);

  const fail = (label: string) => (error: unknown) =>
    shell.say(`${label}: ${error instanceof Error ? error.message : String(error)}`);

  const run = (plan: ActionPlan | ActionRefusal) => {
    if ('refused' in plan) {
      shell.say(plan.refused);
      return;
    }
    input.dispatch(plan.action, plan.input).catch(fail(plan.label));
  };

  /**
   * The effective alignment the Align control reads and shows (docs/archive/rounds/FEATURES.md 2.2 rank 3): the
   * block's typography, a table's caret column, and a closed shape's label centred and middle
   * unless the block says otherwise (the renderer's default, packages/render/src/block-css.ts
   * `.shape-text`); `undefined` reads as Left and Top in the list.
   */
  const alignState = (): { horizontal: string | undefined; vertical: string } => {
    const closedShape = block?.type === 'shape' && !isLineKind(block.shape);
    const horizontal =
      (typography(block).align as string | undefined) ??
      (block?.type === 'table'
        ? (block as TableBlock).columns[input.selection?.cell?.column ?? 0]?.align
        : closedShape
          ? 'center'
          : undefined);
    const vertical =
      block !== undefined && 'valign' in block && typeof block.valign === 'string'
        ? block.valign
        : closedShape
          ? 'middle'
          : 'top';
    return { horizontal, vertical };
  };

  const write = (path: string, value: unknown, label: string) => {
    if (block === undefined) return;
    input
      .dispatch('block.set', {
        slideId: input.slideId,
        blockId: block.id,
        path,
        ...(value === undefined ? {} : { value }),
        baseRevision: input.revision,
      })
      .catch(fail(label));
  };

  const facts = () => factsOf(input, shell.lastLayout);

  /** What a colour op writes for the selected block: the pointer and the current value. */
  const colorTarget = (
    op: TailOp,
  ): { path: string; current: Color | undefined; tones?: true } | null => {
    if (block === undefined) return null;
    switch (op) {
      case 'fillColor':
        /* word art's Fill color is the letters' colour (docs/archive/rounds/OBJECTS.md 4.2 item 4) */
        if (block.type === 'text' && block.outline !== undefined)
          return { path: '/color', current: colorOf(block.color) };
        if (block.type === 'table') {
          const cell = input.selection?.cell ?? { row: 0, column: 0 };
          const styled = (block as TableBlock).cells?.find(
            (each) => each.row === cell.row && each.column === cell.column,
          );
          return { path: '/cells', current: colorOf(styled?.fill) };
        }
        /* a shape or line drawn by the tool carries no fill or stroke field until one is written
           (the schema's shape block has both optional); the swatch writes the field either way.
           Before this the `in` check answered null on a fresh line and the Line color swatch
           wrote nothing (VERIFICATION.md C2-F11, `lines.tail.color-weight-dash-ends`) */
        if (block.type === 'shape') return { path: '/fill', current: colorOf(block.fill) };
        return 'fill' in block ? { path: '/fill', current: colorOf(block.fill) } : null;
      case 'borderColor':
      case 'lineColor':
        if (block.type === 'rule') return { path: '/color', current: colorOf(block.color) };
        if (block.type === 'text' && block.outline !== undefined)
          return { path: '/outline', current: block.outline.color };
        if (block.type === 'table')
          return { path: '/border', current: colorOf((block as TableBlock).border?.color) };
        if (block.type === 'shape') return { path: '/stroke', current: colorOf(block.stroke) };
        return 'stroke' in block ? { path: '/stroke', current: colorOf(block.stroke) } : null;
      case 'imageBorder':
        if (block.type === 'shot' || block.type === 'picture')
          return { path: '/frame', current: colorOf(block.frame?.color) };
        return null;
      case 'textColor':
        /* a heading or a paragraph takes any kit colour once its schema carries `color`
           (docs/archive/rounds/PRODUCT.md 4.1, the fix for the heading swatch that did nothing; the field is the
           integrator's request in build/b5.md); until then the two tones of before */
        if (block.type === 'heading' || block.type === 'paragraph') {
          if (HEADING_TAKES_COLOR)
            return {
              path: '/color',
              current:
                colorOf((block as { color?: Color }).color) ??
                ('tone' in block && block.tone === 'muted' ? 'titanium' : undefined),
            };
          return {
            path: '/tone',
            current: 'tone' in block && block.tone === 'muted' ? 'titanium' : 'ink',
            tones: true,
          };
        }
        /* a shape's label colour is its `color` field, optional in the schema, so a shape drawn by
           the tool has none until a swatch writes it: the `in` check below answered null and the
           Paper swatch wrote nothing on the rectangle (docs/archive/rounds/RETURN.md 2.2 the fix; audit-formatting
           row 77), the gap the focus round closed for text boxes (FOCUS.md rank 12) */
        if (block.type === 'shape') return { path: '/color', current: colorOf(block.color) };
        return 'color' in block ? { path: '/color', current: colorOf(block.color) } : null;
      case 'highlightColor':
        return { path: 'highlight', current: colorOf(input.selection?.marks?.hl) };
      default:
        return null;
    }
  };

  const listOptions = (op: TailOp): ReadonlyArray<ListOption> => {
    switch (op) {
      case 'borderWeight': {
        if (block?.type === 'table') {
          const current = (block as TableBlock).border?.weight ?? 1;
          return [0, 1, 1.5, 2].map((weight) => ({
            id: `weight-${weight}`,
            label: weight === 0 ? 'None' : `${weight} px`,
            value: weight,
            checked: current === weight,
          }));
        }
        if (block?.type === 'text' && block.outline !== undefined) {
          const current = block.outline.width;
          return [1, 1.5, 2].map((weight) => ({
            id: `weight-${weight}`,
            label: `${weight} px`,
            value: weight,
            checked: current === weight,
          }));
        }
        if (block?.type === 'shot' || block?.type === 'picture') {
          const current =
            block.frame?.weight ?? (block.type === 'shot' && block.border === true ? 1 : 0);
          /* Google's list (docs/archive/rounds/POLISH.md 2.5 item 44; polish/build/b4.md R6): None, then the
             schema's SHOT_FRAME_WEIGHTS, one list for the tail, the panel and the schema */
          return [0, ...SHOT_FRAME_WEIGHTS].map((weight) => ({
            id: `weight-${weight}`,
            label: weight === 0 ? 'None' : `${weight} px`,
            value: weight,
            checked: current === weight,
          }));
        }
        const current =
          block !== undefined && 'strokeWidth' in block
            ? block.strokeWidth
            : block?.type === 'shape'
              ? block.width
              : undefined;
        const steps: ReadonlyArray<number> =
          block?.type === 'shape' ? [0, 1, 1.5, 2, 3, 4] : STROKE_WIDTHS;
        return steps.map((weight) => ({
          id: `weight-${weight}`,
          label: weight === 0 ? 'None' : `${weight} px`,
          value: weight,
          checked: (current ?? 1) === weight,
        }));
      }
      case 'lineWeight': {
        const current =
          block?.type === 'rule' ? block.weight : block?.type === 'shape' ? block.width : undefined;
        const steps = block?.type === 'rule' ? [1, 1.5, 2] : [1, 1.5, 2, 3, 4];
        return steps.map((weight) => ({
          id: `line-${weight}`,
          label: `${weight} px`,
          value: weight,
          checked: (current ?? 1) === weight,
        }));
      }
      case 'align': {
        /* Justify sits beside Left, Center and Right while its row is present (docs/archive/rounds/RETURN.md 3.2,
           `formatting.align.toolbar-justify`); a parked row leaves the list with the switch off */
        const items = ALIGN_ITEMS.map((id) => itemById(id)).filter((item) =>
          isPresent(item, menuContext),
        );
        const { horizontal: current, vertical: valign } = alignState();
        const horizontal = items.map((item) => ({
          id: item.id,
          label: item.label,
          value: item,
          checked:
            current === (item.id.endsWith('justified') ? 'justify' : item.label.toLowerCase()) ||
            (current === undefined && item.label === 'Left'),
          ...(item.id.endsWith('justified') && block?.type === 'table'
            ? { doc: 'Justified applies to a text block' }
            : {}),
        }));
        if (!takesValign(block)) return horizontal;
        return [
          ...horizontal,
          ...(['top', 'middle', 'bottom'] as const).map((each) => ({
            id: `valign-${each}`,
            label: each === 'top' ? 'Top' : each === 'middle' ? 'Middle' : 'Bottom',
            value: { valign: each },
            checked: valign === each,
          })),
        ];
      }
      case 'spacing': {
        const current = typography(block).leading;
        return SPACING_ITEMS.map((id, index) => {
          const item = itemById(id);
          return {
            id: item.id,
            label: item.label,
            value: item,
            checked: current === SPACING_STEPS[index]?.leading,
          };
        });
      }
      case 'chartType': {
        const current = block?.type === 'chart' ? (block as ChartBlock).kind : undefined;
        return CHART_KINDS.map((chartKind) => ({
          id: chartKind,
          label: CHART_KIND_LABELS[chartKind],
          value: chartKind,
          checked: current === chartKind,
        }));
      }
      case 'legend': {
        /* an absent field means right (blocks/chart.ts); the check mark reads it so (docs/archive/rounds/FEATURES.md
           2.2 rank 10, audit-objects 15: the tail checked None while the legend was drawn) */
        const current =
          block?.type === 'chart' ? ((block as ChartBlock).legend ?? 'right') : 'right';
        return CHART_LEGENDS.map((legend) => ({
          id: legend,
          label: LEGEND_LABELS[legend] ?? legend,
          value: legend,
          checked: current === legend,
        }));
      }
      case 'numberFormat': {
        const current =
          block?.type === 'chart' ? ((block as ChartBlock).numberFormat ?? 'plain') : 'plain';
        return CHART_NUMBER_FORMATS.map((format) => ({
          id: format,
          label: NUMBER_FORMAT_LABELS[format] ?? format,
          value: format,
          checked: current === format,
        }));
      }
      default:
        return [];
    }
  };

  const pickList = (op: TailOp, option: ListOption) => {
    setPlate(null);
    if (block === undefined) return;
    switch (op) {
      case 'borderWeight': {
        const weight = option.value as number;
        if (many) return run(memberWritePlan(facts(), 'strokeWidth', weight, 'Border weight'));
        if (block.type === 'table')
          return write(
            '/border',
            { ...((block as TableBlock).border ?? {}), weight },
            'Border weight',
          );
        if (block.type === 'text' && block.outline !== undefined)
          return write('/outline', { ...block.outline, width: weight }, 'Border weight');
        if (block.type === 'shot' || block.type === 'picture') {
          const frame = { ...(block.frame ?? {}) } as Record<string, unknown>;
          if (weight === 0) delete frame.weight;
          else frame.weight = weight;
          return write(
            '/frame',
            Object.keys(frame).length === 0 ? undefined : frame,
            'Border weight',
          );
        }
        if (block.type === 'shape')
          return write('/width', weight === 0 ? undefined : weight, 'Border weight');
        return write('/strokeWidth', weight, 'Border weight');
      }
      case 'lineWeight':
        return write(block.type === 'rule' ? '/weight' : '/width', option.value, 'Line weight');
      case 'align':
      case 'spacing': {
        const value = option.value;
        if (value !== null && typeof value === 'object' && 'valign' in value)
          return write('/valign', value.valign === 'top' ? undefined : value.valign, 'Align');
        if (value !== null && typeof value === 'object' && 'id' in value)
          shell.runItem(value as MenuItem);
        return;
      }
      case 'chartType':
        input
          .dispatch('chart.setKind', {
            slideId: input.slideId,
            blockId: block.id,
            kind: option.value,
            baseRevision: input.revision,
          })
          .catch(fail('Chart type'));
        return;
      case 'legend':
      case 'numberFormat': {
        /* the tail's pick goes through the same plan as the panel's select (chart-tools.ts
           chartTailPlan): the default of a field (right, plain) removes it and every other value
           is stored, so Legend > None writes `none` and hides the legend (docs/archive/rounds/FEATURES.md 2.2
           rank 10; audit-objects 15 measured `/legend` written as undefined for None) */
        if (block.type !== 'chart') return;
        const plan = chartTailPlan(block as ChartBlock, op, String(option.value));
        input
          .dispatch(plan.action, chartWriteInput(plan, input.slideId, input.revision))
          .catch(fail(op === 'legend' ? 'Legend' : 'Number format'));
        return;
      }
      default:
        return;
    }
  };

  const pickColor = (op: TailOp, value: Color | 'none') => {
    setPlate(null);
    if (op === 'highlightColor') {
      run(
        textStylePlan(facts(), { highlight: value === 'none' ? null : value }, 'Highlight color'),
      );
      return;
    }
    /* Text color with a range selected in a session (live or parked while the plate was open)
       writes a colour mark on the range, the way Highlight does; with no session on a text box
       or a box the block's own colour is written even though the block carries none yet
       (docs/FOCUS.md rank 12: no colour reached a plain text box) */
    if (op === 'textColor' && input.selection?.range !== undefined && !many) {
      run(textStylePlan(facts(), { color: value === 'none' ? null : value }, 'Text color'));
      return;
    }
    /* Text color on a table with a range or with no cell open writes the colour mark into every
       selected cell's text (docs/archive/rounds/FEATURES.md 2.2 rank 8; editor-shell.ts tableMarksPlan); before
       this the swatch reached no colour target on a table and wrote nothing */
    if (op === 'textColor' && !many && block !== undefined && block.type === 'table') {
      run(textStylePlan(facts(), { color: value === 'none' ? null : value }, 'Text color'));
      return;
    }
    if (
      op === 'textColor' &&
      !many &&
      block !== undefined &&
      (block.type === 'text' || block.type === 'box')
    ) {
      write('/color', value === 'none' ? undefined : value, 'Text color');
      return;
    }
    if (many) {
      const field = op === 'fillColor' ? 'fill' : op === 'textColor' ? 'color' : 'stroke';
      run(memberWritePlan(facts(), field, value === 'none' ? undefined : value, 'Color'));
      return;
    }
    const target = colorTarget(op);
    if (target === null || block === undefined) return;
    if (target.tones) {
      const tone = value === 'none' || value === 'ink' ? undefined : 'muted';
      write(target.path, tone, 'Text color');
      return;
    }
    if (op === 'fillColor' && block.type === 'table') {
      const cell = input.selection?.cell;
      const plan = tablePlan(
        block as TableBlock,
        {
          ...(cell === undefined ? {} : { cell: [cell.row, cell.column] as [number, number] }),
          ...(input.selection?.cells === undefined ? {} : { cells: input.selection.cells }),
        },
        'cellFill',
        { fill: value === 'none' ? null : value },
      );
      if ('refused' in plan) return shell.say(plan.refused);
      input
        .dispatch(plan.action, tableWriteInput(plan, input.slideId, input.revision))
        .catch(fail('Fill color'));
      return;
    }
    if (target.path === '/outline' && block.type === 'text' && block.outline !== undefined) {
      if (value === 'none') return write('/outline', undefined, 'Border color');
      return write('/outline', { ...block.outline, color: value }, 'Border color');
    }
    if (target.path === '/border' && block.type === 'table') {
      const border = { ...((block as TableBlock).border ?? { weight: 1 }) } as Record<
        string,
        unknown
      >;
      if (value === 'none') delete border.color;
      else border.color = value;
      return write('/border', border, 'Border color');
    }
    if (target.path === '/frame' && (block.type === 'shot' || block.type === 'picture')) {
      const frame = { ...(block.frame ?? {}) } as Record<string, unknown>;
      if (value === 'none') delete frame.color;
      else {
        frame.color = value;
        /* a colour on a picture with no weight draws at once at 1 px (docs/archive/rounds/POLISH.md 2.5 item 44;
           polish/build/b4.md R6) */
        if (frame.weight === undefined) frame.weight = 1;
      }
      return write('/frame', Object.keys(frame).length === 0 ? undefined : frame, 'Border color');
    }
    write(target.path, value === 'none' ? undefined : value, 'Color');
  };

  /** The pickers of round two as plates: the dash list, the line decorations, the shape picker. */
  const pickerNode = (op: TailOp, control: TailControl): ReactNode | null => {
    switch (op) {
      case 'borderDash':
      case 'lineDash': {
        /* word art's Border dash is its outline's (docs/archive/rounds/OBJECTS.md 4.2 item 4), written as one
           /outline once the schema carries the field (toolbar-tails.ts WORDART_TAKES_DASH) */
        if (block?.type === 'text' && block.outline !== undefined) {
          const outline = block.outline as { color: Color; width: number; dash?: Dash };
          return (
            <DashList
              picked={outline.dash}
              control={control.control}
              autoFocus
              onPick={(dash) => {
                setPlate(null);
                const next: Record<string, unknown> = { ...outline };
                if (dash === 'solid') delete next.dash;
                else next.dash = dash;
                write('/outline', next, 'Border dash');
              }}
            />
          );
        }
        const current = block !== undefined && 'dash' in block ? (block.dash as never) : undefined;
        return (
          <DashList
            picked={current}
            control={control.control}
            autoFocus
            onPick={(dash) => {
              setPlate(null);
              if (many)
                run(
                  memberWritePlan(
                    facts(),
                    'dash',
                    dash === 'solid' ? undefined : dash,
                    'Border dash',
                  ),
                );
              else run(dashPlan(facts(), dash === 'solid' ? null : dash, control.label));
            }}
          />
        );
      }
      case 'lineStart':
      case 'lineEnd': {
        const end = op === 'lineStart' ? 'start' : 'end';
        const picked =
          block?.type === 'shape' ? (end === 'start' ? block.lineStart : block.lineEnd) : undefined;
        return (
          <LineEndPicker
            end={end}
            picked={picked}
            control={control.control}
            autoFocus
            onPick={(lineEnd) => {
              setPlate(null);
              run(lineEndPlan(facts(), end, lineEnd, control.label));
            }}
          />
        );
      }
      case 'changeShape':
        return (
          <ShapePicker
            picked={block?.type === 'shape' ? block.shape : undefined}
            control={control.control}
            autoFocus
            onPick={(shape) => {
              setPlate(null);
              run(
                shapePickPlan({ id: 'toolbar.changeShape', label: control.label }, facts(), shape),
              );
            }}
          />
        );
      default:
        return null;
    }
  };

  const openPlate = (control: TailControl, anchor: HTMLElement) => {
    if (plate !== null && plate.anchor === anchor) {
      setPlate(null);
      return;
    }
    if (control.arrow !== undefined) {
      const item = itemById(control.arrow);
      if (item.effect?.kind === 'submenu' && item.effect.dynamic !== undefined) {
        if (item.effect.dynamic === 'layouts')
          shell.openLayoutGrid({ purpose: 'apply', anchor, returnFocusTo: anchor });
        else if (shell.renderDynamicSubmenu(item, { viaKeyboard: true }) !== null)
          setPlate({ anchor, plate: { kind: 'dynamic', control, item } });
        else if (item.items === undefined || item.items.length === 0) shell.runItem(item, anchor);
        else
          setPlate({
            anchor,
            plate: {
              kind: 'menu',
              items: visibleItems(item.items, { context: menuContext }),
              label: control.label,
              control,
            },
          });
        return;
      }
      /* the rows the context draws: a parked row leaves the dropdown with the switch off
         (docs/FOCUS.md 3.1; the Line arrow lists Line and Arrow). A dropdown whose first visible
         row is a static submenu lists that submenu's rows in its place, so the Shape button offers
         Rectangle, Rounded rectangle and Ellipse directly (docs/FOCUS.md section 4,
         `shapes.insert.named-rows`) instead of one Shapes row to hover; with Tools > Advanced tools
         on the gallery rows (All shapes, Arrows, Callouts, Equation) follow them (VERIFICATION.md
         C2-F11: the row is driven with the switch on while the feature is parked) */
      let rows = visibleItems(item.items ?? [], { context: menuContext });
      const first = rows[0];
      if (
        first !== undefined &&
        first.effect?.kind === 'submenu' &&
        first.effect.dynamic === undefined
      )
        rows = [...visibleItems(first.items ?? [], { context: menuContext }), ...rows.slice(1)];
      setPlate({
        anchor,
        plate: {
          kind: 'menu',
          items: rows,
          label: control.label,
          control,
        },
      });
      return;
    }
    const op = control.op;
    if (op === undefined) return;
    if (
      op === 'fillColor' ||
      op === 'borderColor' ||
      op === 'lineColor' ||
      op === 'textColor' ||
      op === 'highlightColor' ||
      op === 'imageBorder'
    ) {
      setPlate({ anchor, plate: { kind: 'swatches', op, control } });
      return;
    }
    if (op === 'formatOptions') {
      shell.runControl(control, anchor);
      return;
    }
    if (op === 'editData') {
      shell.openPanel('formatOptions', { section: 'chart' });
      return;
    }
    if (op === 'crop') {
      /* the vector round (docs/archive/rounds/VECTOR.md 4.4): crop has no vector meaning, so an svg picture is
         refused with the one sentence the menu row and the viewer's double click say */
      if (vectorPictureSelected(menuContext)) {
        shell.say(FORMAT.picture.svgCrop);
        return;
      }
      if (input.editor?.cropMode) input.editor.cropMode();
      else shell.say('Double click the picture on the slide to crop it');
      return;
    }
    const node = pickerNode(op, control);
    if (node !== null) {
      setPlate({ anchor, plate: { kind: 'picker', op, control, node } });
      return;
    }
    setPlate({ anchor, plate: { kind: 'list', op, control, options: listOptions(op) } });
  };

  const onControl = (control: TailControl, anchor: HTMLElement) => {
    /* Crop image is a button with the Mask arrow: the button enters crop mode, the arrow opens the shape picker */
    if (control.op === 'crop') {
      openPlate({ ...control, arrow: undefined }, anchor);
      return;
    }
    /* the list buttons write `text.list` with the first preset (docs/FOCUS.md rank 9: the row
       they name is a preset plate, which has nothing to draw on a button); the arrow picks another */
    const list = listButtonOf(control);
    if (list !== null) {
      run(listPlan(facts(), list, control.label));
      return;
    }
    /* the Line button arms the Line tool and its arrow lists the line kinds, the way Text box arms
       the text tool (docs/FOCUS.md `lines.insert.line-drag`, the toolbar route; b3.md R12) */
    if (control.control === 'toolbar.insertLine') {
      shell.runControl(control, anchor);
      return;
    }
    /* the Image button opens the file chooser on click (docs/archive/rounds/PRODUCT.md section 2 rank 17; build/b2.md
       R4); its arrow keeps the Insert > Image sources */
    if (control.control === 'toolbar.insertImage' && input.uploadPicture !== undefined) {
      input.uploadPicture(pictureTargetOf('insert.image.upload', input.slideId, undefined));
      return;
    }
    /* the Shape button arms the rectangle tool the way the Line button arms the line tool, and
       its arrow lists the shapes, so the three insert buttons share one form (docs/archive/rounds/POLISH.md 2.6
       item 74; audit-chrome item 44: Image and Line were splits and Shape a chevron button) */
    if (control.control === 'toolbar.insertShape' && input.onDrawTool !== undefined) {
      input.onDrawTool({ kind: 'shape', shape: 'rectangle' });
      return;
    }
    if (
      control.arrow !== undefined ||
      (control.op !== undefined &&
        control.op !== 'formatOptions' &&
        control.op !== 'font' &&
        /* the Select button's op names its pressed state, not a plate: the click is the shell's,
           which clears the selection and returns the stage to the Select tool (docs/FOCUS.md
           `arrange.toolbar.select`: the button opened an empty list and the tool stayed text) */
        control.op !== 'select')
    ) {
      openPlate(control, anchor);
      return;
    }
    shell.runControl(control, anchor);
  };

  const hide = itemById('view.fullScreen');
  const hideControl: TailControl = {
    control: HIDE_MENUS_CONTROL,
    label: 'Hide the menus',
    icon: 'chevron-up',
    key: hide.key,
    status: 'now',
    item: hide.id,
    doc: 'Gives the slide the room of the menu bar; the same button shows it again',
  };

  /* the More menu lists the folded controls alone, in the tail's order, with their labels */
  const moreItems: MenuItem[] = controls
    .filter((control) => folded.has(control.control))
    .map((control) => ({
      id: `toolbar.more.${control.control}`,
      label: control.label,
      status: control.status,
      ...(control.icon === undefined ? {} : { icon: control.icon }),
      ...(control.key === undefined ? {} : { key: control.key }),
      ...(control.stubReason === undefined ? {} : { stubReason: control.stubReason }),
      ...(control.enabled === undefined ? {} : { enabled: control.enabled }),
      ...(control.disabledReason === undefined ? {} : { disabledReason: control.disabledReason }),
      ...(control.doc === undefined ? {} : { doc: control.doc }),
      ...(control.dividerBefore === undefined ? {} : { dividerBefore: control.dividerBefore }),
      effect: { kind: 'client', handler: 'runAction' },
    }));

  /**
   * The pressed state of a text mark button (SPEC-2 6.2; docs/archive/rounds/PRODUCT.md 3.1, the pressed cell):
   * the marks under the caret or the selection, from the editor's report when it carries them and
   * else from the block's text and the range (`selectionMarks`), so Cmd+B in a session lights the
   * button; a block level bold (the heading's weight) counts as well.
   */
  /** The sentence a control's own plan refuses with, for the buttons that write through a menu row's plan; null when it would write. */
  const refusalOf = (control: TailControl): string | null => {
    if (control.item === undefined || control.op !== undefined) return null;
    if (listButtonOf(control) !== null) {
      const list = listButtonOf(control);
      if (list === null) return null;
      const plan = listPlan(facts(), list, control.label);
      return 'refused' in plan ? plan.refused : null;
    }
    if (
      control.control !== 'toolbar.increaseIndent' &&
      control.control !== 'toolbar.decreaseIndent' &&
      control.control !== 'toolbar.clearFormatting'
    )
      return null;
    const item = itemById(control.item);
    if (item.effect?.kind !== 'action') return null;
    if (!evaluate(control.enabled ?? item.enabled, menuContext)) return null;
    const plan = menuActionPlan(item, facts());
    return 'refused' in plan ? plan.refused : null;
  };

  const markPressed = (control: TailControl): boolean | undefined => {
    const marks = selectionMarks(facts());
    if (control.control === 'toolbar.italic') return marks?.i === true;
    if (control.control === 'toolbar.underline') return marks?.u === true;
    if (control.control === 'toolbar.bold') {
      /* a block weight of 500 (the older toggle) or 700 (word art's Bold, editor-shell
         `wordArtBoldPlan`) reads as bold beside the run mark */
      const weight = typography(block).weight;
      return marks?.b === true || (typeof weight === 'number' && weight >= 500);
    }
    return undefined;
  };

  return (
    <div
      ref={tailRef}
      className={cn('ts-tb-tail', folded.size > 0 && 'has-more')}
      data-control="toolbar.tail"
      data-tail={kind}
      data-folded={folded.size}
    >
      <div ref={pillRef} className="ts-tb-pill">
        {controls.map((control, index) => {
          const key = `${control.control}-${index}`;
          const isFolded = folded.has(control.control);
          const slotClass = cn('ts-tb-slot', isFolded && 'is-folded');
          if (control.op === 'fontSize')
            return (
              <span
                key={key}
                className={slotClass}
                data-slot={control.control}
                aria-hidden={isFolded ? true : undefined}
              >
                <FontSizeField
                  control={control}
                  block={sizeBlock}
                  runSize={selectedRunSize(sizeBlock, input.selection)}
                />
              </span>
            );
          /* the Font dropdown in Google's position, left of the size field (docs/archive/rounds/PRODUCT.md 4.2;
           FontPicker.tsx); the read only family while the catalog is parked (3.4) */
          if (control.op === 'font')
            return (
              <span
                key={key}
                className={slotClass}
                data-slot={control.control}
                aria-hidden={isFolded ? true : undefined}
              >
                <FontField control={control} block={block} readOnly={control.readOnly === true} />
              </span>
            );
          const divider =
            control.dividerBefore === true && index > 0 ? (
              <ToolbarDivider key={`${key}-sep`} />
            ) : null;
          /* a button whose plan refuses reads disabled with the plan's sentence in its tooltip
           (docs/archive/rounds/POLISH.md 2.3 item 18; audit-chrome item 17: Bulleted list drew enabled on a
           heading and answered with a snackbar); the plans are pure, so the read is cheap */
          const refusal = refusalOf(control);
          const drawn: TailControl =
            refusal === null ? control : { ...control, enabled: 'never', disabledReason: refusal };
          const pressed =
            control.op === 'formatOptions'
              ? shell.panel === 'formatOptions'
              : control.control === 'toolbar.theme'
                ? shell.panel === 'themes'
                : control.control === 'toolbar.layout'
                  ? shell.layoutGrid?.purpose === 'apply'
                  : plate?.plate.control.control === control.control
                    ? true
                    : markPressed(control);
          /* Crop image and the two list buttons: the button and its arrow are two controls
             (SPEC-2 4.2; docs/FOCUS.md rank 9) */
          if (
            (control.op === 'crop' ||
              listButtonOf(control) !== null ||
              control.control === 'toolbar.insertLine' ||
              (control.control === 'toolbar.insertShape' && input.onDrawTool !== undefined) ||
              (control.control === 'toolbar.insertImage' && input.uploadPicture !== undefined)) &&
            control.arrow !== undefined
          ) {
            const arrowItem = itemById(control.arrow);
            /* the vector round (docs/archive/rounds/VECTOR.md 4.4; vector/build/b3.md R2): the Crop button is
             disabled with the sentence on an svg picture, the way the menu row is; the Mask arrow
             beside it stays live, since a mask clips the vector as it clips a raster */
            const cropRefused = control.op === 'crop' && vectorPictureSelected(menuContext);
            const mainControl: TailControl = cropRefused
              ? { ...control, enabled: 'never', disabledReason: FORMAT.picture.svgCrop }
              : control;
            return (
              <span
                key={key}
                className={cn(slotClass, 'ts-tb-split')}
                data-slot={control.control}
                aria-hidden={isFolded ? true : undefined}
              >
                {divider}
                <ToolbarButton
                  control={mainControl}
                  onClick={(anchor) => onControl(control, anchor)}
                  className="ts-tb-split-main"
                />
                <button
                  type="button"
                  className="pt-ib pt-icon ts-tb ts-tb-split-arrow"
                  aria-label={arrowItem.label}
                  aria-haspopup="menu"
                  aria-expanded={plate?.plate.control.control === `${control.control}.arrow`}
                  data-control={`${control.control}.arrow`}
                  data-menu-item={arrowItem.id}
                  onClick={(event) =>
                    openPlate(
                      { ...control, control: `${control.control}.arrow`, op: undefined },
                      event.currentTarget,
                    )
                  }
                  {...tipProps({
                    name: arrowItem.label,
                    doc:
                      arrowItem.doc ??
                      (control.op === 'crop'
                        ? 'Shows the picture inside a shape'
                        : control.control === 'toolbar.insertLine'
                          ? 'Line or arrow'
                          : control.control === 'toolbar.insertShape'
                            ? 'Shapes, arrows, callouts and equation symbols'
                            : control.control === 'toolbar.insertImage'
                              ? 'Upload from computer, By URL or a picture of this presentation'
                              : 'Another style'),
                  })}
                >
                  <Icon name="chevron-down" />
                </button>
              </span>
            );
          }
          return (
            <span
              key={key}
              className={slotClass}
              data-slot={control.control}
              aria-hidden={isFolded ? true : undefined}
            >
              {divider}
              <ToolbarButton
                control={drawn}
                onClick={(anchor) => onControl(control, anchor)}
                pressed={pressed}
                chevron={control.dropdown === true || control.arrow !== undefined}
                {...(control.op === 'align' ? { value: alignState().horizontal ?? 'left' } : {})}
              />
            </span>
          );
        })}
        {folded.size > 0 ? (
          <span className="ts-tb-slot ts-tb-more-slot">
            <button
              ref={moreButton}
              type="button"
              className="pt-ib pt-icon ts-tb"
              aria-label="More"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              data-control="toolbar.more"
              data-count={folded.size}
              onClick={() => setMoreOpen((on) => !on)}
              {...tipProps({
                name: 'More',
                doc: `${folded.size === 1 ? 'One more tool' : `${folded.size} more tools`} that did not fit the bar`,
              })}
            >
              <Icon name="ellipsis-horizontal" />
            </button>
            {moreOpen && moreButton.current ? (
              <Menu
                items={moreItems}
                context={menuContext}
                label="More"
                anchor={{ kind: 'element', element: moreButton.current }}
                placement="below"
                returnFocusTo={moreButton.current}
                onSelect={(chosen) => {
                  const control = controls.find(
                    (each) => `toolbar.more.${each.control}` === chosen.id,
                  );
                  if (control !== undefined && moreButton.current)
                    onControl(control, moreButton.current);
                }}
                onClose={() => setMoreOpen(false)}
                id="ts-menu-toolbar-more"
              />
            ) : null}
          </span>
        ) : null}
        {/* the tail's end (SPEC-3 4.4, 6.3, 13.2): the pointer toggle for editors, the View only
          button for a viewer on the editor route; each present only when its predicate says so */}
        {presentControls(TOOLBAR_TAIL_END, menuContext).map((control) => {
          if (control.control === 'toolbar.pointer') {
            const on = input.presence?.pointerMine ?? shell.settings.pointerMine === true;
            return (
              <span
                key={control.control}
                className="ts-tb-slot ts-tb-end"
                data-control="toolbar.end"
              >
                <ToolbarButton
                  control={{
                    ...control,
                    label: on ? PRESENCE.showingMyPointer : PRESENCE.showMyPointer,
                  }}
                  pressed={on}
                  onClick={() => {
                    if (input.presence?.onPointer) input.presence.onPointer(!on);
                    else shell.setSetting('pointerMine', !on);
                  }}
                />
              </span>
            );
          }
          return (
            <span key={control.control} className="ts-tb-slot ts-tb-end" data-control="toolbar.end">
              <ToolbarButton
                control={control}
                onClick={() => shell.openDialog({ id: 'requestAccess', role: 'editor' })}
              />
            </span>
          );
        })}
        {/* Hide the menus is parked with View > Full screen (docs/FOCUS.md 3.2, 3.3) */}
        {isPresent(hide, menuContext) && !look.hiddenTools.includes(HIDE_MENUS_CONTROL) ? (
          <ToolbarButton
            control={hideControl}
            className="ts-tb-hide"
            onClick={() => shell.setCompact(true)}
          />
        ) : null}
      </div>
      {plate !== null ? (
        plate.plate.kind === 'menu' ? (
          <Menu
            items={plate.plate.items}
            context={menuContext}
            label={plate.plate.label}
            anchor={{ kind: 'element', element: plate.anchor }}
            placement="below"
            returnFocusTo={plate.anchor}
            onSelect={(chosen) => shell.runItem(chosen, plate.anchor)}
            onClose={() => setPlate(null)}
            /* the vector round (docs/archive/rounds/VECTOR.md 2.6): a pick in a plate the dropdown opens (the
               Shapes, Arrows, Callouts and Equation rows of the Shape button) closes the dropdown,
               so the click that places the shape lands on the sheet and not on a tile */
            renderDynamic={(item, options) =>
              shell.renderDynamicSubmenu(item, { ...options, onPicked: () => setPlate(null) })
            }
            id={`ts-menu-${plate.plate.control.control}`}
          />
        ) : plate.plate.kind === 'swatches' ? (
          <ColorPlate
            anchor={plate.anchor}
            label={plate.plate.control.label}
            current={colorTarget(plate.plate.op)?.current}
            tones={colorTarget(plate.plate.op)?.tones === true}
            control={plate.plate.control.control}
            onPick={(
              (op: TailOp) => (value: Color | 'none') =>
                pickColor(op, value)
            )(plate.plate.op)}
            onClose={() => setPlate(null)}
          />
        ) : plate.plate.kind === 'picker' || plate.plate.kind === 'dynamic' ? (
          <AnchoredPlate
            anchor={plate.anchor}
            label={plate.plate.control.label}
            control={plate.plate.control.control}
            onClose={() => setPlate(null)}
          >
            {plate.plate.kind === 'picker'
              ? plate.plate.node
              : shell.renderDynamicSubmenu(plate.plate.item, { viaKeyboard: true })}
          </AnchoredPlate>
        ) : (
          <Menu
            items={plate.plate.options.map((option) => ({
              id: `${plate.plate.control.control}.${option.id}`,
              label: option.label,
              status: 'now' as const,
              effect: { kind: 'client' as const, handler: 'runAction' as const },
              /* the check state rides a private value of the zoom setting in the plate's own context */
              checked: { setting: 'zoom' as const, value: option.checked ? '__on__' : '__off__' },
              ...(option.doc === undefined ? {} : { doc: option.doc }),
            }))}
            context={{ ...menuContext, settings: { ...menuContext.settings, zoom: '__on__' } }}
            label={plate.plate.control.label}
            anchor={{ kind: 'element', element: plate.anchor }}
            placement="below"
            returnFocusTo={plate.anchor}
            onSelect={(chosen) => {
              const list = plate.plate;
              if (list.kind !== 'list') return;
              const option = list.options.find(
                (each) => `${list.control.control}.${each.id}` === chosen.id,
              );
              if (option !== undefined) pickList(list.op, option);
            }}
            onClose={() => setPlate(null)}
            id={`ts-menu-${plate.plate.control.control}`}
          />
        )
      ) : null}
    </div>
  );
}

/** A picker plate anchored under a toolbar button: a dialog that closes on Esc and a click outside. */
function AnchoredPlate({
  anchor,
  label,
  control,
  onClose,
  children,
}: {
  anchor: HTMLElement;
  label: string;
  control: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  /* the plate opens under its anchor in the popover layer and scrolls inside the viewport
     (docs/archive/rounds/POLISH.md 2.6 item 53; docs/DESIGN.md 2.3, 2.4): the plate and the picker
     inside it take their max height from the plate's top through `--ts-plate-top` (Pickers.css),
     so a tall picker scrolls inside under its button rather than covering it; it stands under the
     anchor until placed, since the picker inside takes the focus as it mounts */
  const start = useStart(anchor);
  const placed = usePlate(root, { layer: 'popover', anchor, side: 'below', gap: 2 });
  const top = placed?.top ?? start.top;
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (!(event.target instanceof Node)) return;
      if (root.current?.contains(event.target) || anchor.contains(event.target)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [anchor, onClose]);
  return (
    <div
      ref={root}
      className="ts-plate-anchored pt-float ts-chrome"
      role="dialog"
      aria-label={label}
      style={{ ...start, ['--ts-plate-top' as string]: `${top}px` }}
      data-control={`${control}.plate`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' || event.key === 'ArrowLeft') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
          anchor.focus();
        }
      }}
    >
      {children}
    </div>
  );
}

/** The Font size field with its minus and plus (SPEC 3.2 row 13). */
function FontSizeField({
  control,
  block,
  runSize,
}: {
  control: TailControl;
  block: Block | undefined;
  /** the size mark of the selected range (`selectedRunSize`), read before the block's size */
  runSize?: number | undefined;
}) {
  const shell = useEditorShell();
  const enabled =
    control.status === 'now' && evaluate(control.enabled, shell.menuContext) && block !== undefined;
  /* a selected run's own size leads (item 16): the steppers walk the ladder from it and write the
     next step as the run's mark through `apply()` */
  const size = runSize ?? shownSize(block);
  const [typing, setTyping] = useState<string | null>(null);
  /* the typed value as the handlers read it: Enter commits and blurs in one event, and the blur's
     commit ran again on the state the render had bound, so one typed size made two writes and two
     history entries and the first Cmd+Z restored nothing (docs/archive/rounds/RETURN.md 2.14 item 3;
     audit-formatting row 12). The ref is cleared before the write, so the blur finds nothing */
  const typingRef = useRef<string | null>(null);
  const tip = controlTip(control, shell.platform, enabled);

  const apply = (next: number) => {
    if (block === undefined) return;
    /* a list steps the plain ladder 20, 22, 24 and writes `/size`, as the Format > Text > Size rows
       do for it (editor-shell `stepPlainSize`); `/typography` is not a field of a plain block */
    if (block.type === 'plain') {
      const ladder = [...PLAIN_SIZE_LADDER];
      const step = ladder.reduce(
        (best, each) => (Math.abs(each - next) < Math.abs(best - next) ? each : best),
        ladder[0] ?? 20,
      );
      if (step !== next) shell.say(`Font size ${step}: the nearest step of the list's ladder`);
      shell.input
        .dispatch('block.set', {
          slideId: shell.input.slideId,
          blockId: block.id,
          path: '/size',
          value: step,
          baseRevision: shell.input.revision,
        })
        .catch((error: unknown) =>
          shell.say(error instanceof Error ? error.message : String(error)),
        );
      return;
    }
    /* a table's text has its own ladder, 15 to 20 (schema TABLE_SIZES): a typed value outside it
       lands on the nearest end with the end's sentence, never on the validator (docs/archive/rounds/POLISH.md
       2.6 item 59; the walk's 22 answered "Invalid option: expected one of 20|18|17|16|15") */
    if (block.type === 'table') {
      const ladder = [...TABLE_SIZES].sort((a, b) => a - b);
      const floor = ladder[0] ?? 15;
      const ceiling = ladder[ladder.length - 1] ?? 20;
      const step = ladder.reduce(
        (best, each) => (Math.abs(each - next) < Math.abs(best - next) ? each : best),
        floor,
      );
      if (next > ceiling) shell.say(`A table's text is ${ceiling} px at most`);
      else if (next < floor) shell.say(`A table's text is ${floor} px at least`);
      else if (step !== next)
        shell.say(`Font size ${step}: the nearest step of the table's ladder`);
      shell.input
        .dispatch('block.set', {
          slideId: shell.input.slideId,
          blockId: block.id,
          path: '/size',
          value: step,
          baseRevision: shell.input.revision,
        })
        .catch((error: unknown) =>
          shell.say(error instanceof Error ? error.message : String(error)),
        );
      return;
    }
    /* a typed value is honoured (docs/archive/rounds/POLISH.md 2.3 item 16; audit-text item 5: 36 landed on 34
       with a snackbar); the ladder stays for the steppers */
    const step = Math.round(next);
    /* a range selected in a session takes the size as a run mark, as a colour does (item 16), so
       the rest of the box keeps its size; the reducer's text.mark carries it */
    const range = shell.input.selection?.range;
    if (shell.input.selection?.text === true && range !== undefined && range[0] !== range[1]) {
      const path = textPathOf(block, shell.input.selection);
      if (path !== null) {
        shell.input
          .dispatch('slide.update', {
            slideId: shell.input.slideId,
            mutations: [
              {
                op: 'text.mark',
                slideId: shell.input.slideId,
                blockId: block.id,
                path,
                range,
                edit: { kind: 'marks', set: { size: step } },
              },
            ],
            baseRevision: shell.input.revision,
          })
          .catch((error: unknown) =>
            shell.say(error instanceof Error ? error.message : String(error)),
          );
        return;
      }
    }
    shell.input
      .dispatch('block.set', {
        slideId: shell.input.slideId,
        blockId: block.id,
        path: '/typography',
        value: { ...typography(block), size: step },
        baseRevision: shell.input.revision,
      })
      .catch((error: unknown) => shell.say(error instanceof Error ? error.message : String(error)));
  };

  const commit = () => {
    const value = typingRef.current;
    typingRef.current = null;
    setTyping(null);
    if (value === null) return;
    const n = Number(value.trim());
    if (Number.isFinite(n) && n > 0) apply(n);
  };

  const onKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      typingRef.current = null;
      setTyping(null);
      event.currentTarget.blur();
    }
  };

  const fieldTip = tipProps(tip);
  const decrease = itemById('format.text.size.decrease');
  const increase = itemById('format.text.size.increase');
  /* the steppers' keys are the Format menu rows' chords, so the tooltip shows the key that works
     on this keyboard (docs/REBUILD.md R6) */
  const decreaseKey = tooltipKey(decrease.key, shell.platform);
  const increaseKey = tooltipKey(increase.key, shell.platform);
  /* a table's steppers walk the table ladder 15 to 20 (docs/archive/rounds/POLISH.md 2.2 item 5; polish/build/b2.md
     R4): at its ends the button reads disabled with the sentence, and no write reaches the
     validator from the control */
  const tableLadder = [...TABLE_SIZES].sort((a, b) => a - b);
  const stepOf = (direction: 1 | -1): number | null => {
    if (size === null) return null;
    if (block?.type === 'plain') return stepPlainSize(size, direction);
    if (block?.type === 'table') {
      const at = tableLadder.indexOf(size as (typeof tableLadder)[number]);
      const next = tableLadder[(at < 0 ? tableLadder.length - 1 : at) + direction];
      return next ?? null;
    }
    return stepLadder(size, direction);
  };
  const tableEnd = (direction: 1 | -1): string | undefined =>
    block?.type === 'table' && stepOf(direction) === null
      ? direction > 0
        ? `A table's text is ${tableLadder[tableLadder.length - 1]} px at most`
        : `A table's text is ${tableLadder[0]} px at least`
      : undefined;
  const minusEnd = tableEnd(-1);
  const plusEnd = tableEnd(1);
  return (
    <span className={cn('ts-tb-size', !enabled && 'is-disabled')} data-control={control.control}>
      <button
        type="button"
        className="pt-ib pt-icon ts-tb ts-tb-size-step"
        aria-label={decrease.label}
        aria-disabled={enabled && minusEnd === undefined ? undefined : true}
        /* the end sentence as an attribute beside the tooltip's plate, so a machine read of the
           disabled button finds why (the walk's `tables.tail.size-step-ladder` reads it) */
        data-tip-doc={minusEnd}
        data-control="toolbar.fontSize.minus"
        onClick={() => {
          const next = stepOf(-1);
          if (enabled && next !== null) apply(next);
        }}
        {...tipProps({
          name: decrease.label,
          doc: minusEnd ?? 'One step down the type ladder',
          ...(decreaseKey === undefined ? {} : { key: decreaseKey }),
        })}
      >
        <Icon name="minus" />
      </button>
      <input
        className="ts-tb-size-field"
        type="text"
        inputMode="numeric"
        value={typing ?? (size === null ? '' : String(size))}
        aria-label="Font size"
        aria-disabled={enabled ? undefined : true}
        readOnly={!enabled}
        data-control="toolbar.fontSize.value"
        autoComplete="off"
        spellCheck={false}
        /* a session parks while the field holds the focus and resumes with its range when the
           field blurs (viewer InlineText `isParkingField`), so a typed size lands on the selected
           run as a mark (docs/archive/rounds/POLISH.md 2.3 item 16) */
        {...{ [SESSION_PARK_ATTRIBUTE]: 'true' }}
        {...fieldTip}
        onFocus={(event) => {
          fieldTip.onFocus(event);
          event.currentTarget.select();
        }}
        onChange={(event) => {
          typingRef.current = event.target.value;
          setTyping(event.target.value);
        }}
        onKeyDown={(event) => {
          fieldTip.onKeyDown(event);
          onKey(event);
        }}
        onBlur={(event) => {
          fieldTip.onBlur(event);
          if (typingRef.current !== null) commit();
        }}
      />
      <button
        type="button"
        className="pt-ib pt-icon ts-tb ts-tb-size-step"
        aria-label={increase.label}
        aria-disabled={enabled && plusEnd === undefined ? undefined : true}
        data-tip-doc={plusEnd}
        data-control="toolbar.fontSize.plus"
        onClick={() => {
          const next = stepOf(1);
          if (enabled && next !== null) apply(next);
        }}
        {...tipProps({
          name: increase.label,
          doc: plusEnd ?? 'One step up the type ladder',
          ...(increaseKey === undefined ? {} : { key: increaseKey }),
        })}
      >
        <Icon name="plus" />
      </button>
    </span>
  );
}
