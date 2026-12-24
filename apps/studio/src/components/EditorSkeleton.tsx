/**
 * The editor's pending component: the routes /new and /edit draw it on the server where the editor
 * will stand. It is the editor's own frame (EditorShell.css): the band, the slide strip, the tools
 * row, the stage and the notes, on the editor's own classes, so the real parts replace it in place
 * and nothing moves. The tree is static: no state, no effect, no measurement. The strip holds one
 * frame for the one slide of /new (`frames`, the deck's count where a route knows it). The menu
 * names are drawn only for a person who put the menus in a row (docs/redesign/WASH.md 8). Nothing
 * here carries `data-settled`: the specs and the audit wait for the real shell's mark.
 */
/* the chrome's list, pinned to the menu model by a test: the skeleton is in the chunk every route
   loads and the model is not */
import { DEFAULT_MENU_TITLES } from '@turboslide/chrome/menus/default-titles';
import { TurboslideMark } from '@turboslide/chrome/TurboslideMark';

/** The notes pane's default height (packages/chrome/src/NotesPane.tsx NOTES_DEFAULT_HEIGHT). */
const NOTES_HEIGHT = 64;

export type EditorSkeletonProps = {
  /** the filmstrip frames to draw: one for a fresh draft, the deck's slide count where known */
  frames?: number;
};

/** The frames of a route that does not know its count: the editor route before its loader answers. */
export const DEFAULT_FRAMES = 3;

export function EditorSkeleton({ frames = DEFAULT_FRAMES }: EditorSkeletonProps = {}) {
  const count = Math.max(1, Math.min(12, Math.round(frames)));
  const list = Array.from({ length: count }, (_frame, index) => index + 1);
  return (
    <div
      className="pt-viewer is-editor ts-skeleton"
      data-sb="thumbs"
      data-density="thumbs"
      data-skeleton="editor"
      data-frames={count}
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
      <aside className="pt-sb pt-surface ts-filmstrip" aria-hidden="true">
        <div className="ts-skeleton-film">
          {list.map((n) => (
            <span key={n} className="ts-skeleton-frame" />
          ))}
        </div>
      </aside>
      <section className="pt-main" aria-hidden="true">
        <div className="pt-stagewrap">
          <div className="ts-curtain-host">
            <div className="ts-skeleton-sheet" />
          </div>
        </div>
        <div className="ts-notes-slot">
          <div className="ts-skeleton-notes" style={{ height: NOTES_HEIGHT }} />
        </div>
      </section>
    </div>
  );
}
