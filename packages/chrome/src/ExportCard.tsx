import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { Icon } from './icons';
import { useLayer } from './Layer';
import type { NoticeAction } from './notice';
import { tipProps } from './Tooltip';

import './ExportCard.css';

/**
 * The export card at the bottom right: one download, its file name and one line. The line is the
 * progress sentence while the file is made ("Preparing your PDF, slide 3 of 6", never a
 * percentage), then the page count with Details. A saved file's card leaves after
 * EXPORT_CARD_HOLD_MS unless the pointer or the focus is on it; a refusal stays until it is
 * dismissed or replaced. The store is module state, so the card outlives the Download dialog that
 * starts the job.
 */
export type ExportJob = {
  /** the file the job makes: gt-brand.pptx, or both names of a light and dark run */
  name: string;
  state: 'running' | 'saved' | 'failed';
  /** the progress sentence while running, the refusal when failed */
  line: string;
  /** the pages the file holds, shown once it is saved */
  pages: number;
  action?: NoticeAction;
};

/** How long a saved file's card stays while nothing holds it. */
export const EXPORT_CARD_HOLD_MS = 10_000;

let job: ExportJob | null = null;
let serial = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Shows a job on the card, replacing the one on it. */
export function showExportJob(next: ExportJob): void {
  job = next;
  serial += 1;
  emit();
}

/** Changes the job on the card; nothing when no job shows. */
export function updateExportJob(change: Partial<ExportJob>): void {
  if (job === null) return;
  job = { ...job, ...change };
  emit();
}

export function clearExportJob(): void {
  if (job === null) return;
  job = null;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The job on the card, for a reader outside React (the tests). */
export const currentExportJob = (): ExportJob | null => job;
const readJob = currentExportJob;
const readNone = (): null => null;

/** The card's second line: the progress, the page count with the file saved, or the refusal. */
export function exportCardLine(current: ExportJob): string {
  if (current.state !== 'saved') return current.line;
  return `Saved, ${current.pages} page${current.pages === 1 ? '' : 's'}`;
}

const STATE_ICON = {
  running: 'arrow-down-tray',
  saved: 'check',
  failed: 'exclamation',
} as const;

export function ExportCard() {
  const current = useSyncExternalStore(subscribe, readJob, readNone);
  const plate = useRef<HTMLDivElement>(null);
  useLayer(plate, { layer: 'toast', open: current !== null });
  const [held, setHeld] = useState(false);
  const saved = current !== null && current.state === 'saved';
  useEffect(() => {
    if (!saved || held) return undefined;
    const timer = window.setTimeout(clearExportJob, EXPORT_CARD_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [saved, held, current]);
  return (
    <div
      ref={plate}
      className={current === null ? 'ts-export-card pt-float' : 'ts-export-card pt-float is-on'}
      role="status"
      aria-live="polite"
      data-control="export.card"
      data-state={current?.state}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => {
        if (!(
          event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
        ))
          setHeld(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || current === null || current.state === 'running') return;
        event.preventDefault();
        event.stopPropagation();
        clearExportJob();
      }}
    >
      {current === null ? null : (
        <>
          <span className="ts-export-card-pic">
            <Icon name={STATE_ICON[current.state]} />
          </span>
          <span className="ts-export-card-text">
            <b className="ts-export-card-name" data-control="export.card.name">
              {current.name}
            </b>
            <span className="ts-export-card-line pt-num" data-control="export.card.line">
              {exportCardLine(current)}
            </span>
          </span>
          {current.state === 'saved' && current.action !== undefined ? (
            <button
              type="button"
              className="pt-ib is-text is-soft"
              data-control="export.card.action"
              key={serial}
              onClick={() => {
                current.action?.run();
                clearExportJob();
              }}
              {...tipProps({ name: current.action.label, doc: 'Shows what the file holds' })}
            >
              {current.action.label}
            </button>
          ) : null}
          {current.state === 'running' ? null : (
            <button
              type="button"
              className="pt-ib pt-icon"
              aria-label="Dismiss"
              data-control="export.card.dismiss"
              onClick={clearExportJob}
              {...tipProps({ name: 'Dismiss', doc: 'Closes the card', key: 'Esc' })}
            >
              <Icon name="close" />
            </button>
          )}
        </>
      )}
    </div>
  );
}
