/**
 * The editor's pending component: the routes /new and /edit draw it on the server where the editor
 * will stand. It is the editor's own frame (EditorShell.css): the band, the slide strip, the tools
 * row, the stage and the notes, each on a class of its own (the editor's sheets may or may not have
 * landed, and their rules must not move it), so the real parts replace it in place. The tree is static: no state, no effect, no measurement. The strip holds one
 * frame for the one slide of /new (`frames`, the deck's count where a route knows it). The menu
 * names are drawn only for a person who put the menus in a row (docs/redesign/WASH.md 8). Nothing
 * here carries `data-settled`: the specs and the audit wait for the real shell's mark.
 */
import type { ReactNode } from 'react';

/* the chrome's list, pinned to the menu model by a test: the skeleton is in the chunk every route
   loads and the model is not */
import { DEFAULT_MENU_TITLES } from '@turboslide/chrome/menus/default-titles';
import { TurboslideMark } from '@turboslide/chrome/TurboslideMark';

export type EditorSkeletonProps = {
  /** the filmstrip frames to draw: one for a fresh draft, the deck's slide count where known */
  frames?: number;
  /**
   * drawn over the plate where the sheet will be: a share link's first slide
   * (page-parts/open-page.tsx). The inspector's column is kept then for a link that lets its holder
   * edit, which the page learns with the slide (styles.css `data-link`, `data-link-panel`)
   */
  stage?: ReactNode;
};

/** The frames of a route that does not know its count: the editor route before its loader answers. */
export const DEFAULT_FRAMES = 3;

export function EditorSkeleton({ frames = DEFAULT_FRAMES, stage }: EditorSkeletonProps = {}) {
  const count = Math.max(1, Math.min(12, Math.round(frames)));
  const list = Array.from({ length: count }, (_frame, index) => index + 1);
  return (
    <div
      className="pt-viewer is-editor ts-skeleton"
      data-sb="thumbs"
      data-density="thumbs"
      data-skeleton="editor"
      data-frames={count}
      data-link={stage === undefined ? undefined : ''}
      aria-busy="true"
      aria-label="Loading the editor"
    >
      <header className="ts-title-row">
        <div className="ts-title-l">
          <span className="ts-title-home" aria-hidden="true">
            <TurboslideMark size={24} aria-hidden="true" />
          </span>
          <span className="ts-skeleton-title" aria-hidden="true" />
        </div>
      </header>
      <nav className="ts-menubar" aria-hidden="true">
        <div className="ts-menubar-titles">
          {DEFAULT_MENU_TITLES.map((title) => (
            <span key={title} className="ts-menubar-title">
              {title}
            </span>
          ))}
        </div>
      </nav>
      <div className="ts-skeleton-head" aria-hidden="true" />
      <div className="ts-skeleton-tools" aria-hidden="true" />
      <div className="ts-skeleton-strip pt-surface" aria-hidden="true">
        {list.map((n) => (
          <span key={n} className="ts-skeleton-frame" />
        ))}
      </div>
      <div className="ts-skeleton-stage" aria-hidden="true">
        {stage}
        <div className="ts-skeleton-sheet" />
      </div>
      <div className="ts-skeleton-notes" aria-hidden="true" />
    </div>
  );
}
