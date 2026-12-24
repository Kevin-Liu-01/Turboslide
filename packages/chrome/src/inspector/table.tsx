import type { CSSProperties, ReactNode } from 'react';
import { useState } from 'react';

import type { Block } from '@turboslide/schema/blocks';
import type { CellBorder, TableBlock, TableBorderWeight } from '@turboslide/schema/blocks/table';
import { TABLE_BORDER_WEIGHTS, tableRuleWeight } from '@turboslide/schema/blocks/table';
import type { Color } from '@turboslide/schema/color';
import { COLOR_TOKENS } from '@turboslide/schema/color';
import type { Dash } from '@turboslide/schema/shapes';
import { DASHES, DASH_LABELS } from '@turboslide/schema/shapes';
import { SESSION_PARK_ATTRIBUTE } from '@turboslide/viewer/InlineText';

import type { EditorDispatch } from '../dispatch';
import type { EditorHandle, EditorSelection } from '../editor-shell';
import { cn } from '../lib/cn';
import {
  SELECT_CELL,
  cellStyleAt,
  isHeaderRow,
  isMergedAnchor,
  isMultiCell,
  rangeOf,
  tablePlan,
  tableWriteInput,
} from '../table-tools';
import type { TableCommandId, TablePlan, TableSelection } from '../table-tools';
import { ToolButton } from '../ToolButton';
import { tipProps } from '../Tooltip';
import { CheckField, Note, SelectField } from './fields';
import { swatchPaint, useDeckTokens } from './palette';

import './table.css';

/**
 * The Table section of Format options, each property once: Header row, Border (weight, dash,
 * colour of the table's rules), Rows (one Height for the selected rows, Distribute rows), Columns,
 * Cell (the caret's cell or the range: fill and border) and Merge, with a sentence under a button
 * that is off. Every control is one plan of table-tools.ts, run through the editor's
 * `tableCommand` when the shell passes one (so the stage keeps the caret), else dispatched here.
 */
export type TableSectionProps = {
  block: TableBlock;
  slideId: string;
  revision: number;
  dispatch: EditorDispatch;
  /** the caret's cell and the range, in the shell's words */
  selection?: Pick<EditorSelection, 'cell' | 'cells'> | null;
  editor?: Pick<EditorHandle, 'tableCommand'>;
  busy?: boolean;
  onNotice?: (message: string) => void;
  /** the table's measured height in sheet px, which Distribute rows shares out */
  boxHeight?: number;
};

/** The structural props a Format options slot hands its section; the adapter narrows the block. */
export type TableSlotLikeProps = {
  block: Block;
  slide: { id: string };
  revision: number;
  dispatch: EditorDispatch;
  selection?: Pick<EditorSelection, 'cell' | 'cells'> | null;
  editor?: Pick<EditorHandle, 'tableCommand'>;
  busy?: boolean;
  onNotice?: (message: string) => void;
  boxHeight?: number;
};

/** The Table slot: the section for a table block, nothing for any other block. */
export function tableFormatSlot(props: TableSlotLikeProps): ReactNode {
  if (props.block.type !== 'table') return null;
  return (
    <TableSection
      block={props.block as TableBlock}
      slideId={props.slide.id}
      revision={props.revision}
      dispatch={props.dispatch}
      selection={props.selection}
      editor={props.editor}
      busy={props.busy}
      onNotice={props.onNotice}
      boxHeight={props.boxHeight}
    />
  );
}

/** The sentences under the disabled merge buttons. */
export const MERGE_NEEDS_CELLS = 'Select two cells or more to merge';
export const UNMERGE_NEEDS_MERGED = 'Select a merged cell to unmerge';

const WEIGHT_LABELS: Readonly<Record<TableBorderWeight, string>> = {
  0: 'None',
  1: '1 px',
  1.5: '1.5 px',
  2: '2 px',
};

/** The shell's selection as table-tools' words. */
export function tableSelectionOf(selection: TableSectionProps['selection']): TableSelection {
  return {
    ...(selection?.cell === undefined
      ? {}
      : { cell: [selection.cell.row, selection.cell.column] as [number, number] }),
    ...(selection?.cells === undefined ? {} : { cells: selection.cells }),
  };
}

/** A name over the palette with None first. */
function Swatches({
  label,
  name,
  current,
  control,
  disabled,
  onPick,
}: {
  label: string;
  name: string;
  current: Color | undefined;
  control: string;
  disabled: boolean;
  onPick: (color: Color | null) => void;
}) {
  const deckColors = useDeckTokens();
  return (
    <div className="ts-fo-colors">
      <span className="ts-fo-field-label">{name}</span>
      <div className="ts-fo-swatches" role="radiogroup" aria-label={label} data-control={control}>
        <button
          type="button"
          role="radio"
          aria-checked={current === undefined}
          aria-label={`${label} none`}
          className={cn('pt-swatch ts-fo-swatch is-none', current === undefined && 'is-on')}
          data-control={`${control}.none`}
          disabled={disabled}
          onClick={() => onPick(null)}
          {...tipProps({ name: 'None', doc: `Removes the ${label.toLowerCase()}` })}
        />
        {COLOR_TOKENS.map((token) => (
          <button
            key={token}
            type="button"
            role="radio"
            aria-checked={current === token}
            aria-label={`${label} ${token}`}
            className={cn('pt-swatch ts-fo-swatch', current === token && 'is-on')}
            style={{ '--swatch': swatchPaint(token, deckColors) } as CSSProperties}
            data-control={`${control}.${token}`}
            disabled={disabled}
            onClick={() => onPick(token)}
            {...tipProps({ name: token, doc: `Sets the ${label.toLowerCase()}` })}
          />
        ))}
      </div>
    </div>
  );
}

export function TableSection({
  block,
  slideId,
  revision,
  dispatch,
  selection,
  editor,
  busy = false,
  onNotice,
  boxHeight,
}: TableSectionProps) {
  const control = 'formatOptions.table';
  const tableSelection = tableSelectionOf(selection);
  const range = rangeOf(block, tableSelection);
  const cell: [number, number] | undefined =
    tableSelection.cell ?? (range === null ? undefined : [range.r0, range.c0]);
  const hasCell = cell !== undefined;
  const multi = range !== null && isMultiCell(block, range);
  const merged = isMergedAnchor(block, cell);
  const cellStyle = cell === undefined ? {} : cellStyleAt(block, cell);
  /* the Height field's draft while it is typed */
  const [heightDraft, setHeightDraft] = useState<string | null>(null);
  /* the rows the Height field reads and writes: the range's rows, else the caret's row, else
     every row of a table selected by one click */
  const heightRows: number[] =
    range === null
      ? block.rows.map((_row, index) => index)
      : Array.from({ length: range.r1 - range.r0 + 1 }, (_, i) => range.r0 + i);
  const heightValues = heightRows.map((index) => block.rows[index]?.height);
  const sharedHeight =
    heightValues.length > 0 && heightValues.every((value) => value === heightValues[0])
      ? heightValues[0]
      : undefined;
  const heightLabel =
    range === null
      ? 'Height of every row'
      : heightRows.length === 1
        ? `Height of row ${range.r0 + 1}`
        : `Height of rows ${range.r0 + 1} to ${range.r1 + 1}`;

  const say = (message: string) => onNotice?.(message);
  const report = (promise: Promise<unknown>) =>
    promise.catch((error: unknown) => say(error instanceof Error ? error.message : String(error)));

  const run = (plan: TablePlan) => {
    if ('refused' in plan) {
      say(plan.refused);
      return;
    }
    if (editor?.tableCommand !== undefined) {
      editor.tableCommand({ action: plan.action, input: tableWriteInput(plan, slideId, revision) });
      return;
    }
    report(dispatch(plan.action, tableWriteInput(plan, slideId, revision)));
  };

  const command = (id: TableCommandId, options?: Parameters<typeof tablePlan>[3]) =>
    run(tablePlan(block, tableSelection, id, options));

  const writeRows = (rows: TableBlock['rows'], label: string) => {
    report(
      dispatch('block.set', {
        slideId,
        blockId: block.id,
        path: '/rows',
        value: rows,
        baseRevision: revision,
      }).catch((error: unknown) => {
        throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`);
      }),
    );
  };

  /** One /rows write for every selected row; an empty field gives them their content height. */
  const commitHeight = () => {
    if (heightDraft === null) return;
    const trimmed = heightDraft.trim();
    setHeightDraft(null);
    let value: number | undefined;
    if (trimmed !== '') {
      value = Math.round(Number(trimmed));
      if (!Number.isFinite(value) || value <= 0) {
        say('Type a height in px');
        return;
      }
    }
    const rows = block.rows.map((row) => ({ ...row }));
    let changed = false;
    for (const index of heightRows) {
      const target = rows[index];
      if (target === undefined) continue;
      if (value === undefined) {
        if (target.height !== undefined) {
          delete target.height;
          changed = true;
        }
      } else if (target.height !== value) {
        target.height = value;
        changed = true;
      }
    }
    if (changed) writeRows(rows, 'Row height');
  };

  const border = block.border;
  const cellBorder: CellBorder | undefined = cellStyle.border;
  const cellDoc = hasCell ? undefined : SELECT_CELL;
  const heightTip = tipProps({
    name: 'Height',
    doc: 'The selected rows in px; empty takes the content height',
    key: 'Enter',
  });
  const cellWords =
    range === null
      ? null
      : multi
        ? `Cells ${range.r0 + 1},${range.c0 + 1} to ${range.r1 + 1},${range.c1 + 1}`
        : `Cell ${range.r0 + 1},${range.c0 + 1}`;

  return (
    <div className="ts-table-section" data-control={control}>
      <CheckField
        label="Header row"
        checked={isHeaderRow(block)}
        control={`${control}.headerRow`}
        disabled={busy}
        doc="The first row at display weight with a rule under it"
        onChange={() => command('toggleHeader')}
      />

      <div className="ts-table-group" role="group" aria-label="Border" data-group="border">
        <span className="ts-table-heading">Border</span>
        <SelectField
          label="Border weight"
          short="Weight"
          control={`${control}.border.weight`}
          value={String(border?.weight ?? 1)}
          options={TABLE_BORDER_WEIGHTS.map((weight) => ({
            value: String(weight),
            label: WEIGHT_LABELS[weight],
          }))}
          disabled={busy}
          doc="The rules between the cells; None removes them"
          onChange={(raw) =>
            command('tableBorder', { border: { weight: Number(raw) as TableBorderWeight } })
          }
        />
        <SelectField<Dash>
          label="Border dash"
          short="Dash"
          control={`${control}.border.dash`}
          value={border?.dash ?? 'solid'}
          options={DASHES.map((dash) => ({ value: dash, label: DASH_LABELS[dash] }))}
          disabled={busy}
          doc="Solid or one of the five dashes"
          onChange={(dash) => command('tableBorder', { border: { dash } })}
        />
        <Swatches
          name="Color"
          label="Border color"
          current={border?.color}
          control={`${control}.border.color`}
          disabled={busy}
          onPick={(color) => {
            const next: CellBorder = {
              weight: border?.weight ?? 1,
              ...(border?.dash === undefined ? {} : { dash: border.dash }),
            };
            if (color !== null) next.color = color;
            run({
              action: 'block.set',
              input: { blockId: block.id, path: '/border', value: next },
            });
          }}
        />
      </div>

      <div className="ts-table-group" role="group" aria-label="Rows" data-group="rows">
        <span className="ts-table-heading">Rows</span>
        <label className="ts-fo-field">
          <span className="ts-fo-field-label">{heightLabel}</span>
          <input
            type="text"
            inputMode="numeric"
            value={heightDraft ?? (sharedHeight === undefined ? '' : String(sharedHeight))}
            placeholder={heightValues.some((value) => value !== undefined) ? 'mixed' : 'auto'}
            aria-label={heightLabel}
            data-control={`${control}.height`}
            disabled={busy}
            autoComplete="off"
            {...heightTip}
            onChange={(event) => setHeightDraft(event.target.value)}
            onBlur={(event) => {
              heightTip.onBlur(event);
              commitHeight();
            }}
            onKeyDown={(event) => {
              heightTip.onKeyDown(event);
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                setHeightDraft(null);
                event.currentTarget.blur();
              }
            }}
          />
        </label>
        <div className="ts-fo-buttons">
          <ToolButton
            className="ts-fo-button"
            label="Distribute Rows"
            title="Distribute rows"
            doc="Gives every row the same height"
            control={`${control}.distributeRows`}
            menuItem="format.table.distributeRows"
            disabled={busy}
            onClick={() =>
              run(
                tablePlan(
                  block,
                  hasCell ? tableSelection : { cell: [0, 0] },
                  'distributeRows',
                  /* the drawn height less the rule above the first row; without a measure the
                     sizes clear */
                  boxHeight === undefined
                    ? {}
                    : { total: Math.max(1, Math.round(boxHeight - tableRuleWeight(block))) },
                ),
              )
            }
          />
        </div>
      </div>

      <div className="ts-table-group" role="group" aria-label="Columns" data-group="columns">
        <span className="ts-table-heading">Columns</span>
        <div className="ts-fo-buttons">
          <ToolButton
            className="ts-fo-button"
            label="Distribute Columns"
            title="Distribute columns"
            doc="Gives every column the same width"
            control={`${control}.distributeColumns`}
            menuItem="format.table.distributeColumns"
            disabled={busy}
            onClick={() =>
              run(
                tablePlan(block, hasCell ? tableSelection : { cell: [0, 0] }, 'distributeColumns'),
              )
            }
          />
        </div>
      </div>

      {/* these fields act on the cell the caret is in, so focus on one parks that cell's text
          session instead of ending it; the session takes the focus back when the field lets go */}
      <div
        className="ts-table-group"
        role="group"
        aria-label="Cell"
        data-group="cell"
        {...{ [SESSION_PARK_ATTRIBUTE]: 'true' }}
      >
        <span className="ts-table-heading">
          Cell
          {cellWords !== null ? <span className="ts-table-heading-detail">{cellWords}</span> : null}
        </span>
        {!hasCell ? <Note>{SELECT_CELL}</Note> : null}
        <Swatches
          name="Fill color"
          label="Cell fill"
          current={cellStyle.fill}
          control={`${control}.cell.fill`}
          disabled={busy || !hasCell}
          onPick={(fill) => command('cellFill', { fill })}
        />
        <SelectField
          label="Cell border weight"
          short="Border weight"
          control={`${control}.cell.border.weight`}
          value={cellBorder?.weight === undefined ? '' : String(cellBorder.weight)}
          options={[
            { value: '', label: 'Table’s' },
            ...TABLE_BORDER_WEIGHTS.map((weight) => ({
              value: String(weight),
              label: WEIGHT_LABELS[weight],
            })),
          ]}
          disabled={busy || !hasCell}
          doc={cellDoc ?? 'The cell’s own rule; None draws no border'}
          onChange={(raw) => {
            if (raw === '') {
              const rest: CellBorder = { ...cellBorder };
              delete rest.weight;
              command('cellBorder', { border: Object.keys(rest).length === 0 ? null : rest });
              return;
            }
            command('cellBorder', {
              border: { ...cellBorder, weight: Number(raw) as TableBorderWeight },
            });
          }}
        />
        <SelectField<Dash | ''>
          label="Cell border dash"
          short="Border dash"
          control={`${control}.cell.border.dash`}
          value={cellBorder?.dash ?? ''}
          options={[
            { value: '', label: 'Table’s' },
            ...DASHES.map((dash) => ({ value: dash, label: DASH_LABELS[dash] })),
          ]}
          disabled={busy || !hasCell}
          doc={cellDoc ?? 'The cell’s own dash'}
          onChange={(raw) => {
            const next: CellBorder = { ...cellBorder };
            if (raw === '') delete next.dash;
            else next.dash = raw;
            command('cellBorder', { border: Object.keys(next).length === 0 ? null : next });
          }}
        />
        <Swatches
          name="Border color"
          label="Cell border color"
          current={cellBorder?.color}
          control={`${control}.cell.border.color`}
          disabled={busy || !hasCell}
          onPick={(color) => {
            const next: CellBorder = { ...cellBorder };
            if (color === null) delete next.color;
            else next.color = color;
            command('cellBorder', { border: Object.keys(next).length === 0 ? null : next });
          }}
        />
      </div>

      <div className="ts-table-group" role="group" aria-label="Merge" data-group="merge">
        <span className="ts-table-heading">Merge</span>
        <div className="ts-fo-buttons">
          <ToolButton
            className="ts-fo-button"
            label="Merge Cells"
            title="Merge cells"
            doc={multi ? 'Joins the selected cells into one' : MERGE_NEEDS_CELLS}
            control={`${control}.merge`}
            menuItem="format.table.mergeCells"
            disabled={busy || !multi}
            onClick={() => command('merge')}
          />
          <ToolButton
            className="ts-fo-button"
            label="Unmerge Cells"
            title="Unmerge cells"
            doc={merged ? 'Splits the merged cells again' : UNMERGE_NEEDS_MERGED}
            control={`${control}.unmerge`}
            menuItem="format.table.unmergeCells"
            disabled={busy || !merged}
            onClick={() => command('unmerge')}
          />
        </div>
        {!multi ? (
          <p className="ts-fo-note" data-for={`${control}.merge`}>
            {MERGE_NEEDS_CELLS}
          </p>
        ) : null}
        {!merged ? (
          <p className="ts-fo-note" data-for={`${control}.unmerge`}>
            {UNMERGE_NEEDS_MERGED}
          </p>
        ) : null}
      </div>
    </div>
  );
}
