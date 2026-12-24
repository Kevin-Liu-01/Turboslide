import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { createDispatcher } from '@turboslide/agent/dispatch';
import type { ActionContext, Dispatcher } from '@turboslide/agent/dispatch';
import { createLiveAdapter } from '@turboslide/agent/window/adapter';
import type { StudioAdapter } from '@turboslide/agent/window/adapter';
import { presenterActionIds, registerStudioAutomation } from '@turboslide/agent/window/registry';
import { detectPlatform } from '@turboslide/chrome/menus/platform';
import { notify } from '@turboslide/chrome/notice';
import { Snackbar } from '@turboslide/chrome/Snackbar';
import { tipProps } from '@turboslide/chrome/Tooltip';
import { loadPurifier, purifierNow } from '@turboslide/render/blocks/html-escape';
import { slideCounter } from '@turboslide/render/deck';
import { renderSlide } from '@turboslide/render/slide';
import type { ActionId } from '@turboslide/schema/actions';
import { deckAppearance, slideTitle } from '@turboslide/schema/deck';
import type { DeckDocument } from '@turboslide/schema/deck';
import { motionField } from '@turboslide/viewer/model';
import type { ViewerSlide } from '@turboslide/viewer/model';
import { PresenterConsole } from '@turboslide/viewer/present/PresenterConsole';
import { createMoveTracker, openPresentChannel } from '@turboslide/viewer/present/presentSync';
import { stepsOf } from '@turboslide/viewer/slide-clock';
import type {
  MoveTracker,
  PresentChannel,
  PresentEnvelope,
} from '@turboslide/viewer/present/presentSync';
import type { PresentIcons, PresentTip } from '@turboslide/viewer/present/ui';
import { installThemeBridge, readTheme } from '@turboslide/viewer/theme';
import type { Theme } from '@turboslide/viewer/theme';

import type { EditorDeck } from '../server/write';
import { PRESENTER_ICONS } from './presenter-icons';
import { coverRoom, roomOfSlide } from '../page-parts/slide-room';
import { useMountEffect } from './useMountEffect';
import { useRoom } from './useRoom';
import { useStudioSession } from './useStudioSession';

import './PresenterPage.css';

/**
 * Presenter view's page (gslides-parity SPEC 9.3; MILESTONES B6 item 3; docs/spec/SPEC.md 6.10),
 * moved verbatim from routes/present.$deckId.tsx in round four (gslides-parity SPEC-4 0.36, 0.44;
 * PP 3.7, 7 row 2) so the route file holds its options alone and this module, with `renderSlide`
 * and the console, is read by the route's component only: the router's code splitting puts it in
 * the presenter's own chunk, the renderer leaves the entry every route loads, and the editor
 * preloads that chunk when the pointer enters the Slideshow arrow (editor/EditorRoot.tsx).
 *
 * The page renders the unskipped slides once for the console's live frames and syncs with the
 * slideshow window over BroadcastChannel('turboslide:<deckId>') with localStorage as the fallback:
 * the audience reports its slide and follows the console's goto, so arrow keys in either window
 * move both. The console is a window API owner too (`presenter`, with view.goto and view.present)
 * and, when its address carries `?agent=1` (docs/archive/rounds/SYNC.md 3.10), attaches to the studio's session
 * registry, so `deck_goto_slide` over /mcp lands here when this is the page attached, and the
 * audience window follows over the channel; without the flag the console makes no function
 * request after its load.
 */

/* the five chrome icons as their own module, so the route does not load the chrome's icon set
   (presenter-icons.tsx; the focus round, VERIFICATION C2-F18) */
const ICONS: PresentIcons = PRESENTER_ICONS;

const tip: PresentTip = (content) => tipProps(content);

/**
 * The play list of the console: the deck's unskipped slides in order (SPEC 7.2.1), each rendered
 * once through the same renderer the viewer routes use, with its notes. `n` keeps the deck
 * position so the counter and the audience agree on which slide is which.
 */
export function presenterSlides(
  document: DeckDocument,
  deckId: string,
  theme: Theme,
): ViewerSlide[] {
  const { deck, slides } = document;
  const assetBase = `/decks/${deckId}/`;
  const out: ViewerSlide[] = [];
  let n = 0;
  for (const section of deck.sections) {
    for (const slideId of section.slideIds) {
      const slide = slides[slideId];
      if (!slide) continue;
      n += 1;
      if (slide.skip === true) continue;
      const rendered = renderSlide(deck, slide, {
        theme,
        chrome: true,
        assetBase,
        /* the block ids let the previews draw a slide at a step of its clock (LiveClone `hidden`) */
        blockAttrs: true,
        gtWord: true,
        /* the previews are clones and choose a picture's file by their size (HR-PC#6) */
        thumbs: true,
      });
      out.push({
        id: slideId,
        n,
        title: slideTitle(slide, n),
        kind: slide.kind,
        sectionId: section.id,
        html: rendered.html,
        /* the presenter's frames follow Insert > Slide numbers like the show's (render/deck.ts slideCounter) */
        counter: slideCounter(deck, slide, 1, 1) !== '',
        ...(slide.notes !== undefined ? { notes: slide.notes } : {}),
        ...motionField(deck.defaults, slide),
      });
    }
  }
  return out;
}

type Live = {
  play: readonly ViewerSlide[];
  index: number;
  step: number;
  connected: boolean;
  revision: number;
};

export function PresenterPage({
  payload,
  agent = false,
}: {
  payload: EditorDeck;
  /** ?agent=1 from the route: the console attaches a studio session (docs/archive/rounds/SYNC.md 3.10) */
  agent?: boolean;
}) {
  const { deckId, document } = payload;
  /* the slides draw the deck's own appearance, as the editor's stage does; the console's chrome
     keeps the chrome's theme (docs/NEXT.md 4.1.3 item 15; audit-brand-surfaces rank 5: the
     presenter drew a light deck on black in dark chrome) */
  const theme: Theme = deckAppearance(document.deck);
  const platform = useMemo(() => detectPlatform(), []);
  /* an html block draws its plate in the page until the parser has loaded (docs/hardening/
     HARDENING.md HR-W#6), so a deck that holds one starts the load and renders again after it */
  const [parser, setParser] = useState(() => purifierNow() !== null);
  useMountEffect(() => {
    const holdsHtml =
      document.deck.html?.markup !== undefined ||
      Object.values(document.slides).some((slide) => slide.html?.markup !== undefined) ||
      JSON.stringify(document.slides).includes('"type":"html"');
    if (purifierNow() !== null || !holdsHtml) return;
    void loadPurifier()
      .then(() => setParser(true))
      .catch(() => undefined);
  });
  const play = useMemo(
    () => presenterSlides(document, deckId, theme),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the parser's arrival renders again
    [document, deckId, theme, parser],
  );
  const [index, setIndex] = useState(0);
  /* the slide clock's step and the slide's click steps, from the audience's state or this console's moves */
  const [clock, setClock] = useState({ step: 0, steps: 0 });
  const [connected, setConnected] = useState(false);
  const channel = useRef<PresentChannel | null>(null);
  /* this window's move in flight: a late answer to an older press is never followed */
  const moves = useRef<MoveTracker | null>(null);
  const live = useRef<Live>({
    play,
    index,
    step: clock.step,
    connected,
    revision: document.deck.revision,
  });
  live.current = { play, index, step: clock.step, connected, revision: document.deck.revision };

  useMountEffect(() => installThemeBridge());

  const shown = play[index];
  useRoom(
    deckId,
    roomOfSlide(document.deck, shown === undefined ? undefined : document.slides[shown.id]),
    coverRoom(document.deck, document.slides),
  );

  /* follow the audience window: its state on hello and on every move, and its own goto */
  const follow = useCallback((slideId: string, step?: number, steps?: number) => {
    const at = live.current.play.findIndex((slide) => slide.id === slideId);
    if (at < 0) return;
    setIndex(at);
    const motion = live.current.play[at]?.motion;
    const next = { step: step ?? 0, steps: steps ?? stepsOf(motion) };
    /* the same facts keep the same object: a state that changes nothing renders nothing (the
       presenter audit of a95d4097d, item 5) */
    setClock((was) => (was.step === next.step && was.steps === next.steps ? was : next));
  }, []);

  useMountEffect(() => {
    const onMessage = (message: PresentEnvelope) => {
      switch (message.type) {
        case 'state':
          setConnected(true);
          if (moves.current?.follows(message) === false) return;
          follow(message.slideId, message.step, message.steps);
          return;
        case 'goto':
          if (message.role === 'audience') follow(message.slideId, message.step);
          return;
        case 'bye':
          if (message.role === 'audience') setConnected(false);
          return;
        default:
          return;
      }
    };
    const opened = openPresentChannel(deckId, 'presenter', onMessage);
    channel.current = opened;
    moves.current = createMoveTracker(opened.id);
    opened.post({ type: 'hello' });
    /* a tab closed or reloaded never unmounts: the page hiding says bye, and a page back from the
       back-forward cache says hello again, which the show answers with its state (the presenter
       audit of a95d4097d, item 5) */
    const onPageHide = () => opened.post({ type: 'bye' });
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) opened.post({ type: 'hello' });
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      opened.post({ type: 'bye' });
      opened.close();
      channel.current = null;
      moves.current = null;
    };
  });

  /* the console's own move: local first, then the audience window follows; a step names the
     state after it on that slide (HTML-SLIDES-DESIGN 2.6), 'end' the slide after its last step.
     The audience's states hold back until one answers this move (createMoveTracker). */
  const goto = useCallback((to: number, at: number | 'end' = 0) => {
    const target = live.current.play[to];
    if (target === undefined) return;
    const steps = stepsOf(target.motion);
    const step = at === 'end' ? steps : Math.max(0, Math.min(steps, at));
    setIndex(to);
    setClock({ step, steps });
    const seq = channel.current?.post({ type: 'goto', slideId: target.id, step }) ?? 0;
    moves.current?.sent(seq);
  }, []);

  /* the window API owner (SPEC 7.4: the presenter answers view.goto and view.present), built once:
     its actions read the page through refs, so a render builds no dispatcher (the presenter audit
     of a95d4097d, item 5); another deck in the same page builds it again */
  const [ownerEl, setOwnerEl] = useState<HTMLElement | null>(null);
  const [adapter] = useState(() =>
    createLiveAdapter(presenterAdapter(deckId, live, goto, channel)),
  );
  const adapterDeck = useRef(deckId);
  if (adapterDeck.current !== deckId) {
    adapterDeck.current = deckId;
    adapter.update(presenterAdapter(deckId, live, goto, channel));
  }
  useLayoutEffect(() => {
    if (!ownerEl) return;
    return registerStudioAutomation(adapter.adapter, ownerEl);
  }, [ownerEl, adapter]);
  useStudioSession({ deckId, author: 'presenter', enabled: agent });

  return (
    <>
      {/* the theme's sprite, once, so every <use href="#..."> in the frames resolves */}
      <div
        className="ts-sprite"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: payload.sprite }}
      />
      <PresenterConsole
        title={document.deck.title}
        slides={play}
        index={index}
        step={clock.step}
        steps={clock.steps}
        theme={theme}
        connected={connected}
        platform={platform}
        onGoto={goto}
        onSay={(message) => void notify(message)}
        icons={ICONS}
        tip={tip}
      />
      <Snackbar />
      <span ref={setOwnerEl} className="ts-owner" data-owner="presenter" data-active="true" />
    </>
  );
}

function presenterAdapter(
  deckId: string,
  live: { current: Live },
  goto: (index: number) => void,
  channel: { current: PresentChannel | null },
): StudioAdapter {
  const dispatcher: Dispatcher = createDispatcher();
  const context: ActionContext = { author: { kind: 'human', name: 'presenter' } };
  const on = <T,>(id: ActionId, run: (input: T) => unknown): void => {
    dispatcher.register(id, (input) => run(input as T));
  };
  /* the view.* outputs: exactly the view state the action table declares (viewStateSchema) */
  const viewState = (at: number, present: boolean) => {
    const current = live.current.play[at];
    return {
      slideId: current?.id ?? '',
      n: Math.max(1, current?.n ?? 1),
      mode: 'slide' as const,
      theme: readTheme(),
      present,
    };
  };
  /* describe().state: the view state plus the console's own facts */
  const state = () => {
    const { play, index, connected, revision } = live.current;
    return { deckId, revision, ...viewState(index, true), index, total: play.length, connected };
  };
  on<{ slideId: string }>('view.goto', (input) => {
    const at = live.current.play.findIndex((slide) => slide.id === input.slideId);
    if (at < 0) throw new RangeError(`No slide "${input.slideId}" in the show`);
    goto(at);
    return viewState(at, true);
  });
  on<{ on: boolean }>('view.present', (input) => {
    channel.current?.post({ type: 'present', on: input.on });
    return viewState(live.current.index, input.on);
  });
  return {
    owner: 'presenter',
    actions: presenterActionIds(),
    invoke: (action, input) => {
      if (!presenterActionIds().includes(action)) {
        throw new RangeError(
          `The presenter owner does not expose "${action}"; open /edit/${deckId} for it.`,
        );
      }
      return dispatcher.dispatch(action, input ?? {}, context);
    },
    state,
  };
}
