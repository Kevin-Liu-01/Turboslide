import type { CSSProperties } from 'react';

import type { EditorOverlayView } from '@turboslide/viewer/Editor';

import type { IdentityView, VersionDiffView } from './editor-shell';
import { cn } from './lib/cn';
import { IdentityChip } from './presence/IdentityChip';
import { diffBlocksOnSlide, diffRunsOnSlide, hatchAngle, identityOfAuthor } from './versions-model';

import './ShowChanges.css';

/**
 * Show changes: the overlay of `version.diff` between the selected version and the one before it.
 * Each changed block gets a hatched plate with its author's disc outside its top right corner; the
 * hatch turns per author. An inserted block carries a ring, a removed block whose box is still
 * measured a stroke, a changed run an underline for an insert and a strike for a delete. Everything
 * is absolute inside the overlay.
 */
export type ShowChangesProps = {
  view: EditorOverlayView;
  diff: VersionDiffView;
  identities?: Readonly<Record<string, IdentityView>>;
};

function place(box: readonly [number, number, number, number], k: number): CSSProperties {
  return { left: box[0] * k, top: box[1] * k, width: box[2] * k, height: box[3] * k };
}

export function ShowChanges({ view, diff, identities }: ShowChangesProps) {
  const { k, boxes } = view;
  const plates = diffBlocksOnSlide(diff, view.slideId);
  const edits = diffRunsOnSlide(diff, view.slideId);
  return (
    <>
      {plates.map(({ author, index, blockId, ops }) => {
        const box = boxes.blocks[blockId];
        const identity = identityOfAuthor(author, identities);
        const angle = hatchAngle(index);
        const removed = ops.includes('block.remove');
        const inserted = ops.includes('block.insert');
        if (!box) return null;
        return (
          <span
            key={`${index}:${blockId}`}
            className="ts-change-group"
            data-block={blockId}
            data-author={identity.principalId}
          >
            <span
              className={cn(
                'ts-change-plate',
                removed && 'is-removed',
                inserted && 'is-inserted',
                angle === 'bayer' && 'is-bayer',
              )}
              style={{
                ...place(box, k),
                ...(angle === 'bayer' ? {} : ({ '--ts-hatch': `${angle}deg` } as CSSProperties)),
              }}
              data-control="versions.change"
              aria-hidden="true"
            />
            <span
              className="ts-change-chip"
              style={{ left: (box[0] + box[2]) * k + 4, top: box[1] * k - 12 }}
            >
              <IdentityChip identity={identity} size={24} />
            </span>
          </span>
        );
      })}
      {edits.map(({ key, kind }) => {
        const box = boxes.runs[key];
        if (!box) return null;
        return (
          <span
            key={`edit:${key}:${kind}`}
            className={cn('ts-change-run', `is-${kind}`)}
            style={place(box, k)}
            data-control="versions.changeRun"
            data-kind={kind}
            aria-hidden="true"
          />
        );
      })}
    </>
  );
}
