import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { useState } from 'react';

import { useMountEffect } from './lib/useMountEffect';
import { Seg } from './Seg';
import type { SegOption } from './Seg';
import { usePtShell } from './shell-context';
import { MODE_ORDER, previewId } from './shell-data';
import type { ShellMode } from './shell-data';
import { ThemeButton } from './ThemeButton';
import { ToolButton } from './ToolButton';
import { tipProps } from './Tooltip';
import { TurboslideMark } from './TurboslideMark';
import { toggleFullscreen } from './useShellKeys';

import './Toolbar.css';

/**
 * The viewer's band (docs/redesign/WASH.md 6), in the editor band's places: the list key, the mark
 * and the deck's name on the left; the pager and the switcher between the slide, the grid and the
 * book in the middle; what a reader does with the deck on the right, with Present the one filled
 * key. On a phone the middle group stands at the bottom, under the thumb (Toolbar.css).
 */
export type ToolbarProps = {
  /** the deck's title */
  title: string;
  /** where the mark goes; the mark alone when the page has nowhere to go back to (the embed) */
  homeHref?: string;
  /** the route's own controls, first in the right group */
  slot?: ReactNode;
};

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/* the action words of directive 7.6 */
const MODE_LABEL: Record<ShellMode, string> = {
  slide: 'Slide',
  grid: 'Grid',
  book: 'Book',
};

const MODE_ACTION: Record<ShellMode, string> = {
  slide: 'One at a time',
  grid: 'Everything as a grid',
  book: 'Read top to bottom',
};

const MODE_KEY: Partial<Record<ShellMode, string>> = { grid: 'G', book: 'B' };

/**
 * The switcher's options for the modes a route offers, always in the one order Slide, Grid, Book.
 * The default mode's title says that Escape returns to it; the others name their letter.
 */
function modeOptions(modes: readonly ShellMode[]): readonly SegOption<ShellMode>[] {
  const first = modes[0];
  return MODE_ORDER.filter((mode) => modes.includes(mode)).map((mode) => {
    const key = MODE_KEY[mode];
    let title: string;
    if (mode === first) title = `${MODE_ACTION[mode]}, where Escape returns`;
    else if (key) title = `${MODE_ACTION[mode]} (${key})`;
    else title = `Slide view: ${MODE_ACTION[mode].toLowerCase()}`;
    return { value: mode, label: MODE_LABEL[mode], icon: mode, title };
  });
}

/**
 * The count as a control: `1 of 85` reads the place, a click opens a number field, Enter goes
 * there. Hovering it previews the next slide through the preview layer.
 */
function Count() {
  const shell = usePtShell();
  const { index, total, paged, noun } = shell;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const next = paged[index + 1];
  /* the place keeps the width of the last slide's number, so paging moves no key beside it */
  const digits = { '--pt-digits': String(total).length } as CSSProperties;

  const open = () => {
    setValue('');
    setEditing(true);
  };

  const close = () => setEditing(false);

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const n = parseInt(value, 10);
    const item = paged[n - 1];
    if (!item) {
      shell.say(`No ${noun} ${value || n}`);
      return;
    }
    close();
    if (shell.mode === 'grid')
      shell.setMode(shell.modes.includes('slide') ? 'slide' : (shell.modes[0] ?? 'slide'));
    shell.select(item.id);
  };

  const fieldTip = tipProps({
    name: `Go to a ${noun}`,
    doc: `Type the ${noun} number; Enter goes there, Escape keeps the place.`,
    key: 'Enter',
  });

  if (editing) {
    return (
      <span className="pt-count is-editing" style={digits}>
        <input
          ref={(el) => el?.focus()}
          className="pt-count-field"
          type="text"
          inputMode="numeric"
          maxLength={3}
          value={value}
          placeholder={String(Math.max(1, index + 1))}
          aria-label={`Go to a ${noun} by number`}
          data-control="view.goto"
          {...fieldTip}
          onChange={(event) => setValue(event.target.value.replace(/\D/g, ''))}
          onKeyDown={(event) => {
            fieldTip.onKeyDown(event);
            onKey(event);
          }}
          onBlur={(event) => {
            fieldTip.onBlur(event);
            close();
          }}
        />
        <span>of {total}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      className="pt-ib pt-count"
      style={digits}
      aria-label={`${noun} ${index + 1} of ${total}`}
      data-preview={next ? previewId(next) : undefined}
      data-control="view.count"
      onClick={open}
      {...tipProps({
        name: `${capitalize(noun)} ${index < 0 ? total : index + 1} of ${total}`,
        doc: `Click, type a ${noun} number and press Enter to go there; digits typed on the sheet do the same.`,
      })}
    >
      {index < 0 ? (
        <>
          <b>{total}</b>
          <span>{noun}s</span>
        </>
      ) : (
        <>
          <b>{index + 1}</b>
          <span>of {total}</span>
        </>
      )}
    </button>
  );
}

export function Toolbar({ title, homeHref, slot }: ToolbarProps) {
  const shell = usePtShell();
  const { modes, keys, noun, mode, index, sidebarOpen, helpOpen, narrow } = shell;
  const [fullscreen, setFullscreen] = useState(false);
  const slideOffered = modes.includes('slide');
  const paging = keys === 'paged' || !slideOffered;

  useMountEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    onChange();
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  });

  /* a paged route's toast names the item (`Link to slide 12 copied`). On a
     phone the share sheet is the way to hand a link on; a dismissed sheet is
     not an error. */
  const copyLink = async () => {
    const url = window.location.href;
    const done =
      keys === 'paged' && index >= 0 ? `Link to ${noun} ${index + 1} copied` : 'Link copied';
    if (narrow && typeof navigator.share === 'function') {
      try {
        await navigator.share({ url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      shell.say(done);
    } catch {
      // no clipboard (an insecure context, or permission refused): show the address instead
      shell.say(url);
    }
  };

  /* presenting from the book or the grid opens the slide on the current item first */
  const presentNow = () => {
    if (mode !== 'slide') shell.setMode('slide');
    shell.setPresent(true);
  };

  const mark = <TurboslideMark size={24} aria-hidden="true" />;
  return (
    <div className="pt-toolbar" role="toolbar" aria-label="Viewer controls">
      <div className="pt-bar-l">
        <ToolButton
          icon="sidebar"
          title="Show or hide the list ([)"
          doc="The slide list at the left; S does the same."
          pressed={sidebarOpen}
          quiet
          className="pt-list"
          control="view.sidebar"
          onClick={() => shell.setSidebar(!sidebarOpen)}
        />
        {homeHref ? (
          <a
            className="pt-ib pt-icon pt-bar-home"
            href={homeHref}
            aria-label="Every deck"
            data-control="view.home"
            {...tipProps({ name: 'Turboslide', doc: 'Back to the deck list.' })}
          >
            {mark}
          </a>
        ) : (
          <span className="pt-bar-home">{mark}</span>
        )}
        <span
          className="pt-bar-deck"
          {...tipProps({ name: title, doc: 'The deck this view shows.' })}
        >
          {title}
        </span>
      </div>
      <div className="pt-bar-c">
        {paging ? (
          <div className="pt-pager">
            <ToolButton
              icon="prev"
              title="Previous (left arrow)"
              doc="The slide before this one; Page up, Backspace, K and H do the same."
              control="view.prev"
              onClick={() => shell.step(-1)}
            />
            <Count />
            <ToolButton
              icon="next"
              title="Next (right arrow)"
              doc="The slide after this one; Space, Page down, J and L do the same."
              control="view.next"
              onClick={() => shell.step(1)}
            />
          </div>
        ) : null}
        {modes.length > 1 ? (
          <Seg
            options={modeOptions(modes)}
            value={mode}
            onChange={shell.setMode}
            label="View"
            iconOnly
            control="view.mode"
            toggle
          />
        ) : null}
      </div>
      <div className="pt-bar-r">
        {slot}
        <ThemeButton className="pt-theme" label iconOnly />
        <ToolButton
          icon={fullscreen ? 'exit-fullscreen' : 'fullscreen'}
          title={fullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
          doc={
            fullscreen
              ? 'Leaves the browser’s fullscreen; the chrome stays as it was.'
              : 'The browser’s fullscreen, the chrome kept; Present hides it too.'
          }
          className="pt-full"
          control="view.fullscreen"
          onClick={() => {
            void toggleFullscreen();
          }}
        />
        <ToolButton
          icon="link"
          title="Copy Link"
          doc="Copies the address of this view, slide and mode included, to the clipboard."
          control="view.copyLink"
          onClick={() => {
            void copyLink();
          }}
        />
        <ToolButton
          icon="help"
          title="Keyboard shortcuts (?)"
          ariaLabel="Help"
          doc="The card of every key this route answers."
          pressed={helpOpen}
          control="view.help"
          onClick={() => shell.setHelp(!helpOpen)}
        />
        {slideOffered ? (
          <ToolButton
            icon="present"
            label="Present"
            title="Present (P)"
            doc="Presentation mode: the sheet alone with the chrome hidden; Escape returns."
            solid
            className="pt-present-btn"
            control="view.present"
            onClick={presentNow}
          />
        ) : null}
      </div>
    </div>
  );
}
