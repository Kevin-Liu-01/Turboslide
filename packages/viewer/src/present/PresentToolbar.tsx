import type { ReactNode } from 'react';

import { counterText } from './presentModel';
import type { PresentPlatform } from './presentKeys';
import { PRESENT_TEXT } from './strings';
import { defaultTip, PresentIcon } from './ui';
import type { PresentIcons, PresentTip } from './ui';

import './PresentToolbar.css';

/**
 * The controls of a show (gslides-parity SPEC 9.2; docs/redesign/WASH.md 6): one floating pill at
 * the foot of the room that rises when the pointer comes near and leaves two seconds after it goes.
 * Previous, the slide number that opens the slide list, Next; then the laser pointer, full screen,
 * Options and Exit. The bar is always in the tree so Tab reaches it (SPEC 13.5); `shown` only draws
 * it. The parent owns every state and the two popovers; the bar reports the anchors they open from.
 */
export type PresentToolbarProps = {
  index: number;
  total: number;
  /** the pointer is near, a control has focus or a popover is open */
  shown: boolean;
  laser: boolean;
  fullscreen: boolean;
  listOpen: boolean;
  optionsOpen: boolean;
  platform: PresentPlatform;
  onPrevious: () => void;
  onNext: () => void;
  onList: (anchor: HTMLElement) => void;
  onLaser: () => void;
  onFullscreen: () => void;
  onExit: () => void;
  onOptions: (anchor: HTMLElement) => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  /** the id of the slide list, for aria-controls */
  listId?: string;
  optionsId?: string;
  icons?: PresentIcons;
  tip?: PresentTip;
};

function Button({
  control,
  name,
  doc,
  keyLabel,
  pressed,
  expanded,
  haspopup,
  controls,
  tip,
  onClick,
  children,
}: {
  control: string;
  name: string;
  doc?: string;
  /** the key as words, for the tooltip chip; `key` itself is React's */
  keyLabel?: string;
  pressed?: boolean;
  expanded?: boolean;
  haspopup?: 'menu' | 'listbox';
  controls?: string;
  tip: PresentTip;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  const content = {
    name,
    ...(doc !== undefined ? { doc } : {}),
    ...(keyLabel !== undefined ? { key: keyLabel } : {}),
  };
  const classes = ['pt-ib pt-icon'];
  if (pressed || expanded) classes.push('is-on');
  return (
    <button
      type="button"
      className={classes.join(' ')}
      data-control={control}
      aria-label={name}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-haspopup={haspopup}
      aria-controls={controls}
      onClick={onClick}
      {...tip(content)}
    >
      {children}
    </button>
  );
}

export function PresentToolbar({
  index,
  total,
  shown,
  laser,
  fullscreen,
  listOpen,
  optionsOpen,
  platform,
  onPrevious,
  onNext,
  onList,
  onLaser,
  onFullscreen,
  onExit,
  onOptions,
  onPointerEnter,
  onPointerLeave,
  listId,
  optionsId,
  icons,
  tip = defaultTip,
}: PresentToolbarProps) {
  const mod = platform === 'mac' ? 'Cmd' : 'Ctrl';
  return (
    <div
      className={shown ? 'ts-present-bar pt-float is-shown' : 'ts-present-bar pt-float'}
      role="toolbar"
      aria-label={PRESENT_TEXT.toolbar}
      data-control="present.toolbar"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <Button
        control="present.previous"
        name={PRESENT_TEXT.previous}
        keyLabel="Left arrow"
        tip={tip}
        onClick={onPrevious}
      >
        <PresentIcon name="previous" icons={icons} />
      </Button>
      <button
        type="button"
        className={listOpen ? 'pt-ib ts-present-count is-on' : 'pt-ib ts-present-count'}
        data-control="present.counter"
        aria-haspopup="listbox"
        aria-expanded={listOpen}
        aria-controls={listId}
        onClick={(event) => onList(event.currentTarget)}
        {...tip({
          name: PRESENT_TEXT.slideList,
          doc: 'The slide number; opens the list of slides to jump to one',
        })}
      >
        {counterText(index, total)}
      </button>
      <Button
        control="present.next"
        name={PRESENT_TEXT.next}
        keyLabel="Right arrow"
        tip={tip}
        onClick={onNext}
      >
        <PresentIcon name="next" icons={icons} />
      </Button>
      <span className="ts-present-gap" aria-hidden="true" />
      <Button
        control="present.laser"
        name={laser ? PRESENT_TEXT.laserOff : PRESENT_TEXT.laserOn}
        keyLabel="L"
        pressed={laser}
        tip={tip}
        onClick={onLaser}
      >
        <PresentIcon name="laser" icons={icons} />
      </Button>
      <Button
        control="present.fullScreen"
        name={fullscreen ? PRESENT_TEXT.exitFullScreen : PRESENT_TEXT.enterFullScreen}
        keyLabel={platform === 'mac' ? `${mod} Shift F` : 'F11'}
        tip={tip}
        onClick={onFullscreen}
      >
        <PresentIcon name={fullscreen ? 'exitFullscreen' : 'fullscreen'} icons={icons} />
      </Button>
      <Button
        control="present.options"
        name={PRESENT_TEXT.options}
        expanded={optionsOpen}
        haspopup="menu"
        controls={optionsId}
        tip={tip}
        onClick={(event) => onOptions(event.currentTarget)}
      >
        <PresentIcon name="options" icons={icons} />
      </Button>
      <Button
        control="present.exit"
        name={PRESENT_TEXT.exit}
        keyLabel="Esc"
        tip={tip}
        onClick={onExit}
      >
        <PresentIcon name="exit" icons={icons} />
      </Button>
    </div>
  );
}
