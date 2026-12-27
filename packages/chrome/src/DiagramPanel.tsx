import { useState } from 'react';

import type { DiagramKind, DiagramStyle } from '@turboslide/schema/diagrams';
import { DIAGRAM_TEMPLATES, clampDiagramCount } from '@turboslide/schema/diagrams';
import type { Position } from '@turboslide/schema/position';

import type { EditorDispatch } from './dispatch';
import { PANELS } from './menus/strings';
import { Panel } from './Panel';
import {
  DIAGRAM_TILE_VIEW,
  DiagramPreview,
  DiagramStylePicker,
  DiagramTypePicker,
} from './pickers/DiagramPicker';
import { ToolButton } from './ToolButton';
import { tipProps } from './Tooltip';

import './inspector/fields.css';
import './inspector/stepper.css';
import './DiagramPanel.css';

/**
 * The Diagram panel, opened by Insert > Diagram: a live preview drawn from `diagrams.ts`, the six
 * types as tiles, the count under the type's own noun (Levels, Steps, Dates, Items), the three
 * styles, and Insert, which runs one `diagram.insert`: the group lands as positioned objects
 * centred on the sheet and a slide that is not a canvas yet is converted. The panel stays open
 * after an insert, so a second diagram is one more click.
 */
export type DiagramPanelProps = {
  slideId: string;
  revision: number;
  dispatch: EditorDispatch;
  onClose: () => void;
  onNotice?: (message: string) => void;
  /** where the diagram lands; the default box when absent */
  box?: Position;
  busy?: boolean;
};

const PREVIEW_BOX: Position = { x: 20, y: 20, w: 280, h: 140 };

export function DiagramPanel({
  slideId,
  revision,
  dispatch,
  onClose,
  onNotice,
  box,
  busy = false,
}: DiagramPanelProps) {
  const words = PANELS.diagram;
  const [kind, setKind] = useState<DiagramKind>('process');
  const [counts, setCounts] = useState<Partial<Record<DiagramKind, number>>>({});
  const [style, setStyle] = useState<DiagramStyle>('outline');
  const [pending, setPending] = useState(false);
  const template = DIAGRAM_TEMPLATES[kind];
  const count = clampDiagramCount(kind, counts[kind] ?? template.counts.min + 1);
  const control = 'insert.diagram';

  const setCount = (next: number) =>
    setCounts({ ...counts, [kind]: clampDiagramCount(kind, next) });

  const insert = () => {
    if (pending || busy) return;
    setPending(true);
    dispatch('diagram.insert', {
      slideId,
      kind,
      count,
      style,
      ...(box === undefined ? {} : { pos: box }),
      baseRevision: revision,
    })
      .then(() => onNotice?.(`${template.label} diagram added`))
      .catch((error: unknown) => onNotice?.(error instanceof Error ? error.message : String(error)))
      .finally(() => setPending(false));
  };

  const countTip = tipProps({
    name: template.counts.noun,
    doc: `${template.counts.min} to ${template.counts.max}`,
  });

  return (
    <Panel
      title={words.title}
      onClose={onClose}
      control="panel.diagram"
      className="ts-diagram-panel"
    >
      <div className="ts-diagram-body">
        <div className="ts-diagram-live" data-control={`${control}.preview`}>
          <DiagramPreview
            blocks={template.make(count, style, PREVIEW_BOX, 'preview')}
            box={{ x: 0, y: 0, w: DIAGRAM_TILE_VIEW.w, h: DIAGRAM_TILE_VIEW.h }}
            label={`${template.label} with ${count} ${template.counts.noun.toLowerCase()}`}
            className="is-live"
          />
        </div>

        <DiagramTypePicker
          value={kind}
          onChange={setKind}
          control={`${control}.type`}
          disabled={busy}
        />

        <div
          className="ts-fo-field ts-diagram-count"
          role="group"
          aria-label={template.counts.noun}
        >
          <span className="ts-fo-field-label" id="ts-diagram-count-label">
            {template.counts.noun}
          </span>
          <div className="ts-ctl-stepper">
            <ToolButton
              title={`Fewer ${template.counts.noun.toLowerCase()}`}
              doc={`Down to ${template.counts.min}`}
              icon="minus"
              className="ts-ctl-step"
              control={`${control}.count.less`}
              disabled={busy || count <= template.counts.min}
              onClick={() => setCount(count - 1)}
            />
            <input
              type="number"
              className="ts-ctl-number"
              value={count}
              min={template.counts.min}
              max={template.counts.max}
              aria-labelledby="ts-diagram-count-label"
              data-control={`${control}.count`}
              disabled={busy}
              {...countTip}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value)) setCount(value);
              }}
            />
            <ToolButton
              title={`More ${template.counts.noun.toLowerCase()}`}
              doc={`Up to ${template.counts.max}`}
              icon="plus"
              className="ts-ctl-step"
              control={`${control}.count.more`}
              disabled={busy || count >= template.counts.max}
              onClick={() => setCount(count + 1)}
            />
          </div>
        </div>

        <DiagramStylePicker
          kind={kind}
          count={count}
          value={style}
          onChange={setStyle}
          control={`${control}.style`}
          disabled={busy}
        />

        <ToolButton
          label={words.insert}
          title={words.insert}
          doc={`Adds the ${template.label.toLowerCase()} to this slide as one group`}
          solid
          className="ts-diagram-insert"
          control={`${control}.insert`}
          disabled={busy || pending}
          onClick={insert}
        />
      </div>
    </Panel>
  );
}
