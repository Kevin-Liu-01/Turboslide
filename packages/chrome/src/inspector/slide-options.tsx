import { useContext } from 'react';

import { EditorShellContext } from '../editor-shell-context';
import { Icon } from '../icons';
import { evaluate, findItem, isPresent } from '../menus/model';
import { tipProps } from '../Tooltip';

import './slide-options.css';

/** The slide's own commands, in the order a person reaches for them; the Slide menu holds each. */
const SLIDE_OPTIONS = [
  'slide.changeTheme',
  'slide.changeBackground',
  'slide.transition',
  'slide.playback',
] as const;

/**
 * What the inspector shows while nothing is selected: the slide's theme, background, transition
 * and playback, each the command of the Slide menu. Without the editor's shell there is nothing
 * to run and nothing is drawn.
 */
export function SlideOptions() {
  const shell = useContext(EditorShellContext);
  if (shell === null) return null;
  const items = SLIDE_OPTIONS.map((id) => findItem(id)).filter(
    (item) => item !== undefined && isPresent(item, shell.menuContext),
  );
  return (
    <div className="ts-slide-options">
      {items.map((item) =>
        item === undefined ? null : (
          <button
            key={item.id}
            type="button"
            className="ts-slide-option"
            data-control={`formatOptions.${item.id}`}
            disabled={!evaluate(item.enabled, shell.menuContext)}
            onClick={(event) => shell.runItem(item, event.currentTarget)}
            {...tipProps({ name: item.label, doc: item.doc ?? '' })}
          >
            <Icon name={item.icon ?? 'swatch'} size={20} />
            <span>{item.label.replace('Change ', '').replace(/^./, (c) => c.toUpperCase())}</span>
          </button>
        ),
      )}
    </div>
  );
}
