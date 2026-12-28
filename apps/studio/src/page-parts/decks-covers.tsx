import Link from 'next/link';
import type { FocusEventHandler, KeyboardEventHandler, ReactNode, RefObject } from 'react';
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';

/* the base glyphs alone, without the editor's set (hardening HR-PC#2) */
import { Icon } from '@turboslide/chrome/icons-base';
import { HOME } from '@turboslide/chrome/menus/page-words';
import { tipProps } from '@turboslide/chrome/Tooltip';

import type { DeckCard } from '../server/decks';
import { Thumb } from './deck-card-parts';

/**
 * Covers, the deck list's default view (docs/redesign/WASH.md 6): one deck in the middle at full
 * size, its neighbours beside it and every deck in the dock below. It is a native horizontal
 * scroller that snaps to a cover, so a finger, a trackpad and the arrow keys all move it and a
 * second input bends the first. The covers shrink with their distance from the middle through a
 * scroll driven animation (decks.css), which the compositor runs; this module only says which deck
 * stands in the middle, from an observer on the scroller's centre line, and never reads layout in
 * a scroll.
 */

/** Moves the covers to a deck, or one deck on from the one they stand at or are on their way to. */
export type CoversHandle = {
  goTo: (deckId: string, how?: 'smooth' | 'instant') => void;
  step: (by: -1 | 1) => void;
};

/** A wheel that turns down moves one cover per this much travel, and rests between two. */
const WHEEL_STEP_PX = 48;
const WHEEL_REST_MS = 260;

const still = (): boolean =>
  document.documentElement.hasAttribute('data-reduce-motion') ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Covers({
  cards,
  centre,
  onCentre,
  handle,
  children,
  onKeyDown,
  onFocus,
  root,
}: {
  cards: ReadonlyArray<DeckCard>;
  /** the deck in the middle */
  centre: string;
  onCentre: (deckId: string) => void;
  handle: RefObject<CoversHandle | null>;
  /** the entries, one `li[data-deck]` per card in the cards' order */
  children: ReactNode;
  onKeyDown: KeyboardEventHandler<HTMLElement>;
  onFocus: FocusEventHandler<HTMLElement>;
  root: (element: HTMLElement | null) => void;
}) {
  const track = useRef<HTMLUListElement>(null);
  const centred = useRef(onCentre);
  centred.current = onCentre;

  /* the deck a turn is on its way to, so a second press in the same turn counts from there */
  const heading = useRef<string | null>(null);

  const goTo = useCallback((deckId: string, how: 'smooth' | 'instant' = 'smooth') => {
    const scroller = track.current;
    const cover = scroller?.querySelector<HTMLElement>(`[data-deck="${CSS.escape(deckId)}"]`);
    if (scroller === null || cover === null || cover === undefined) return;
    const jump = how === 'instant' || still();
    heading.current = jump ? null : deckId;
    scroller.scrollTo({
      left: cover.offsetLeft - (scroller.clientWidth - cover.offsetWidth) / 2,
      behavior: jump ? 'instant' : 'smooth',
    });
  }, []);

  /* the deck on the centre line; the observer's root is one pixel wide there */
  const order = cards.map((card) => card.id).join('|');
  const first = useRef(centre);
  first.current = centre;
  const step = useCallback(
    (by: -1 | 1) => {
      const ids = order.split('|');
      const next = ids[ids.indexOf(heading.current ?? first.current) + by];
      if (next !== undefined) goTo(next);
    },
    [goTo, order],
  );
  useImperativeHandle(handle, () => ({ goTo, step }), [goTo, step]);
  /* the turn is over when the covers rest, or when a hand takes them */
  useEffect(() => {
    const scroller = track.current;
    if (scroller === null) return undefined;
    const rest = () => {
      heading.current = null;
    };
    scroller.addEventListener('scrollend', rest);
    scroller.addEventListener('pointerdown', rest);
    return () => {
      scroller.removeEventListener('scrollend', rest);
      scroller.removeEventListener('pointerdown', rest);
    };
  }, []);
  useEffect(() => {
    const scroller = track.current;
    if (scroller === null || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset['deck'];
          if (!entry.isIntersecting || id === undefined) continue;
          if (heading.current === id) heading.current = null;
          centred.current(id);
        }
      },
      { root: scroller, rootMargin: '0px -50% 0px -50%' },
    );
    for (const cover of scroller.querySelectorAll(':scope > [data-deck]')) observer.observe(cover);
    return () => observer.disconnect();
  }, [order]);

  /* a page shown again, or a list whose order changed, stands on the deck it was left on */
  useLayoutEffect(() => goTo(first.current, 'instant'), [goTo, order]);

  /* a mouse wheel turns the covers one at a time; a trackpad's sideways travel is the browser's */
  useEffect(() => {
    const scroller = track.current;
    if (scroller === null) return undefined;
    let travel = 0;
    let last = 0;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const now = event.timeStamp;
      if (now - last < WHEEL_REST_MS) return;
      travel += event.deltaMode === 1 ? event.deltaY * 24 : event.deltaY;
      if (Math.abs(travel) < WHEEL_STEP_PX) return;
      step(travel < 0 ? -1 : 1);
      travel = 0;
      last = now;
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, [step]);

  return (
    <ul
      ref={(element) => {
        track.current = element;
        root(element);
      }}
      className="ts-cards ts-covers"
      data-control="home.cards"
      aria-label={HOME.recent}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
    >
      <li className="ts-covers-new">
        <Link
          href="/new"
          data-control="home.new"
          aria-label={HOME.blank}
          {...tipProps({ name: HOME.blank, doc: 'Starts an untitled presentation.' })}
        >
          <Icon name="plus" size={40} />
        </Link>
      </li>
      {children}
    </ul>
  );
}

/**
 * The dock: a new presentation, the GT brand deck, then every deck as a small picture. It shows
 * where the middle stands in the whole list and moves it there. The keyboard walks the covers
 * themselves, so the pictures are left out of the tab order.
 */
export function Dock({
  cards,
  centre,
  onPick,
  start,
}: {
  cards: ReadonlyArray<DeckCard>;
  centre: string;
  onPick: (deckId: string) => void;
  /** the starting points before the decks */
  start: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dock = bar.current;
    const on = dock?.querySelector<HTMLElement>('[aria-current="true"]');
    if (dock === null || on === null || on === undefined) return;
    const left = on.offsetLeft - (dock.clientWidth - on.offsetWidth) / 2;
    dock.scrollTo({ left, behavior: still() ? 'instant' : 'smooth' });
  }, [centre]);
  return (
    <div className="ts-dock" role="group" aria-label="All presentations">
      <div ref={bar} className="ts-dock-bar">
        {start}
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            className="ts-dock-item"
            tabIndex={-1}
            aria-current={card.id === centre ? 'true' : undefined}
            aria-label={card.title}
            data-control={`home.dock.${card.id}`}
            onClick={() => onPick(card.id)}
            {...tipProps({ name: card.title, doc: 'Brings this presentation to the middle.' })}
          >
            <Thumb card={card} size="row" />
          </button>
        ))}
      </div>
    </div>
  );
}
