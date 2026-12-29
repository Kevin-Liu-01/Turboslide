import { use, useCallback, useEffect, useRef, useState } from 'react';

import { FRESH_ASKS_MS, lateCover } from './late-cover';
import type { DeckOpenFacts } from './recent';
import type { DeckCard } from '../server/decks';

// The pieces of a deck card that /decks (./decks-page.tsx) and /decks/trash (./trash-page.tsx)
// share: the card's dates, its thumbnail, the facts the Recent record keeps, the list's column
// words and the streamed listing. They sit apart from the home page's module because a page that
// imports one export of a client module loads the whole module in the App Router: the trash
// loaded the home page's 1.17 MB of script for these where main's route split loaded 569 KB
// (docs/rebuild/lane-1.md, step 31).

/** `Sep 12, 2026`, or the time for a stamp of the same day. */
export function shortDate(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (iso === '' || Number.isNaN(date.getTime())) return iso;
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** The size a thumbnail is drawn at: a card, a row's small frame, or a cover that fills the page. */
export type ThumbSize = 'card' | 'row' | 'cover';

/**
 * The thumbnail of a card: the render route's downsampled capture (server/thumbs.ts thumbUrl).
 * Every view draws the 320 px one, which is the capture every save writes, so the dock, the rows
 * and the piles have it as soon as the covers do and changing the view asks for nothing. A cover
 * draws the 1280 px capture over it (`sharp`).
 */
function cardThumbUrl(card: ThumbCard, width: 320 | 1280) {
  const slide = card.slide ?? card.firstSlide;
  if (slide === null) return null;
  return `/api/render/${encodeURIComponent(slide)}?deck=${encodeURIComponent(card.id)}&theme=${card.appearance}&w=${width}&r=${card.revision}`;
}

/** What a thumbnail reads of its deck. */
type ThumbCard = Pick<
  DeckCard,
  'id' | 'title' | 'firstSlide' | 'appearance' | 'revision' | 'updatedAt'
> & {
  /** another slide of the deck than its first (a pile's sheets) */
  slide?: string;
};

/** The facts the Recent record keeps of a card (./-recent.ts). */
export function openFactsOf(card: DeckCard): DeckOpenFacts {
  return {
    title: card.title,
    appearance: card.appearance,
    firstSlide: card.firstSlide,
    revision: card.revision,
    slides: card.slides,
    room: card.room,
  };
}

/** The column words of the list Round 1 added (docs/NEXT.md 4.1.3 item 10). */
export const DECKS_PAGE = {
  name: 'Name',
  lastOpened: 'Last opened',
  slides: 'Slides',
  actions: 'Actions',
} as const;

/**
 * The listing as it streams and as it refreshes (SPEC-4 0.29): the component suspends on the
 * promise it mounted with (the server part streams that one behind the document and React resumes
 * here when it lands), and every later promise of the server part (`router.refresh()` after a
 * rename, a copy, an undo) resolves through an effect into the same mounted list, so the cards
 * stay on the page while the store answers and no card is ever in the document twice. A promise
 * the store refuses on a refetch leaves the list as it was; the first one's refusal is the
 * route's error, as before.
 *
 * A promise a server component passes arrives as React's flight thenable, whose `then` answers
 * nothing and which has no `catch`, so every chain here starts from `Promise.resolve` of it.
 */
export function useStreamedList<T>(promise: Promise<T>): T {
  const first = useRef(promise);
  const initial = use(first.current);
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    if (promise === first.current) return;
    let alive = true;
    Promise.resolve(promise)
      .then((next) => {
        if (alive) setValue(next);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [promise]);
  return value;
}

/**
 * How many times one card asks the render route for its capture in one page life: the first ask
 * when the browser loads the lazy image, and one more each time the card comes back into view
 * after a failed ask, up to this count. There is no timed retry (docs/archive/rounds/POLISH.md items 90 and
 * 111): the polish round's verifier read the listing asking `/api/render/<slide>` 243 times in
 * 14 s for 98 cards on the blob tier, every card that answered 404 or 204 asking again after 3 s,
 * after 6 s and once more on viewport entry, and the load took 10 s with 46 to 77 console errors.
 * A capture that is not there is the plate; the next view asks once more.
 */
const THUMB_ASKS_PER_VIEW_MAX = 3;

/**
 * The timed asks of a deck edited in the last FRESH_MS alone: its capture is being made behind the
 * first answer (server/thumbs.ts `renderBehind`), so the card asks again until it has it. A list
 * holds one or two such decks, so the count of asks stays small however long the list is. A card
 * that draws the picture from before the edit asks the same way (./late-cover.ts).
 */
const FRESH_MS = 10 * 60_000;

/** The sharp picture's further asks: one cover at a time has it, whatever the deck's age. */
const SHARP_ASKS_MS = [3000, 8000];

/** A picture that takes longer than this fades in; a quicker one is there with the page. */
const LATE_MS = 250;

/** How long a cover rests in the middle before its sharp picture is asked for. */
const SHARP_REST_MS = 180;

/**
 * A card's thumbnail (docs/archive/rounds/PRODUCT.md 3.6): the render route's capture of slide 1, and under it
 * from the first paint the deck's paper, so a card is never a grey box. The title stands on the
 * paper once the card has stopped waiting for the picture, so a picture on its way lands on plain
 * paper and never replaces words. One ask per view (docs/archive/rounds/POLISH.md items 90 and 111): the browser asks
 * once when the lazy image nears the viewport; a failed ask leaves the plate standing, and the
 * card asks once more only when it leaves the viewport and comes back (a new view), at most
 * THUMB_ASKS_PER_VIEW_MAX times in the page's life. A fresh deck's capture on save lands behind
 * the stream's close (server/card-thumb.ts), after the list has opened, so a deck edited just now
 * asks again by the clock (FRESH_ASKS_MS) and its picture arrives without a reload.
 */
export function Thumb({
  card,
  eager = false,
  plate = false,
  size = 'card',
  sharp = false,
}: {
  card: ThumbCard;
  eager?: boolean;
  size?: ThumbSize;
  /** draws the 1280 px capture over the small one, for the cover in the middle */
  sharp?: boolean;
  /** true draws the plate alone: a card this browser remembers before the listing or the store's own head confirms the deck still exists (main's cdbd0dd5; the round folds those cards into the grid) */
  plate?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  /* no further ask runs by the clock: the title takes the picture's place */
  const [settled, setSettled] = useState(false);
  const [late, setLate] = useState(false);
  /* the card left the viewport after its failed ask: the next entry is a new view */
  const wasOut = useRef(false);
  const box = useRef<HTMLSpanElement>(null);
  const base = plate ? null : cardThumbUrl(card, 320);
  /* the ask that answered with the current picture, for the base it was made for */
  const [newer, setNewer] = useState<{ base: string; added: string } | null>(null);
  const added = newer !== null && newer.base === base ? newer.added : '';
  const url =
    base === null
      ? null
      : added !== ''
        ? `${base}${added}`
        : attempt === 0
          ? base
          : `${base}&retry=${attempt}`;
  const { updatedAt } = card;
  useEffect(() => {
    const el = box.current;
    if (!failed || el === null) return undefined;
    const again = () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    };
    const wait = FRESH_ASKS_MS[attempt];
    if (wait !== undefined && Date.now() - Date.parse(updatedAt) < FRESH_MS) {
      const timer = setTimeout(again, wait);
      return () => clearTimeout(timer);
    }
    setSettled(true);
    if (
      attempt + 1 >= THUMB_ASKS_PER_VIEW_MAX + FRESH_ASKS_MS.length ||
      typeof IntersectionObserver === 'undefined'
    )
      return undefined;
    wasOut.current = false;
    const observer = new IntersectionObserver((entries) => {
      const inView = entries.some((entry) => entry.isIntersecting);
      if (!inView) {
        wasOut.current = true;
        return;
      }
      if (!wasOut.current) return;
      observer.disconnect();
      again();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [failed, attempt, updatedAt]);
  useEffect(() => {
    if (loaded) return undefined;
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(timer);
  }, [loaded]);
  /* the address of the picture on the card: the last one stands while the next one loads */
  const [drawn, setDrawn] = useState<string | null>(null);
  const land = useCallback((img: HTMLImageElement, ok: boolean) => {
    setLoaded(ok);
    setFailed(!ok);
    setDrawn(ok ? img.getAttribute('src') : null);
  }, []);
  /* a picture the document asked for may have answered before React attached its handlers */
  const picture = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete) land(img, img.naturalWidth > 0);
    },
    [land],
  );
  const capture = url !== null && !failed;
  /* a cover that has been in the middle keeps its sharp picture; one passed over in a scroll
     never asks for it */
  const [wasSharp, setWasSharp] = useState(false);
  const [sharpened, setSharpened] = useState(false);
  const [sharpAsk, setSharpAsk] = useState(0);
  const [sharpFailed, setSharpFailed] = useState(false);
  useEffect(() => {
    if (!sharp || wasSharp) return undefined;
    const timer = setTimeout(() => setWasSharp(true), SHARP_REST_MS);
    return () => clearTimeout(timer);
  }, [sharp, wasSharp]);
  useEffect(() => {
    const wait = SHARP_ASKS_MS[sharpAsk];
    if (!sharpFailed || wait === undefined) return undefined;
    const timer = setTimeout(() => {
      setSharpFailed(false);
      setSharpAsk((n) => n + 1);
    }, wait);
    return () => clearTimeout(timer);
  }, [sharpFailed, sharpAsk]);
  const sharpCover = plate ? null : cardThumbUrl(card, 1280);
  const sharpBase =
    capture && loaded && wasSharp && !sharpFailed && sharpCover !== null
      ? `${sharpCover}${added}`
      : null;
  /* a deck edited just now may have answered with the picture from before the edit */
  useEffect(() => {
    if (base === null || url === null || drawn !== url || added !== '') return undefined;
    if (!(Date.now() - Date.parse(updatedAt) < FRESH_MS)) return undefined;
    let alive = true;
    void lateCover(base, url).then(async (found) => {
      if (found === null) return;
      /* both sizes are ready before either changes, so the cover never blurs on the way */
      const next = [`${base}${found}`];
      if (wasSharp && sharpCover !== null) next.push(`${sharpCover}${found}`);
      await Promise.all(
        next.map((src) => {
          const img = new Image();
          img.src = src;
          return img.decode().catch(() => undefined);
        }),
      );
      if (alive) setNewer({ base, added: found });
    });
    return () => {
      alive = false;
    };
  }, [drawn, base, url, added, updatedAt, wasSharp, sharpCover]);
  const sharpUrl =
    sharpBase === null || sharpAsk === 0 ? sharpBase : `${sharpBase}&retry=${sharpAsk}`;
  return (
    <span
      ref={box}
      className={size === 'row' ? 'ts-hm-card-thumb ts-row-thumb' : 'ts-hm-card-thumb'}
      data-size={size}
      data-theme={card.appearance}
      data-thumb={capture ? 'capture' : 'plate'}
      data-loaded={capture && loaded ? '' : undefined}
      data-waiting={settled || (capture && loaded) ? undefined : ''}
      data-late={late ? '' : undefined}
      aria-hidden="true"
    >
      <span className="ts-hm-card-plate">{card.title}</span>
      {capture ? (
        <img
          ref={picture}
          className="ts-hm-card-pic"
          src={url}
          width={size === 'row' ? 64 : 320}
          height={size === 'row' ? 36 : 180}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={(event) => land(event.currentTarget, true)}
          onError={(event) => land(event.currentTarget, false)}
        />
      ) : null}
      {sharpUrl !== null ? (
        <img
          key={sharpUrl}
          className="ts-hm-card-sharp"
          src={sharpUrl}
          width={1280}
          height={720}
          alt=""
          decoding="async"
          data-loaded={sharpened ? '' : undefined}
          onLoad={() => setSharpened(true)}
          onError={() => setSharpFailed(true)}
        />
      ) : null}
    </span>
  );
}
