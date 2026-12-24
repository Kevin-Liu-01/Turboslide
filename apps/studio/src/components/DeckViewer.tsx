import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { createDispatcher } from '@turboslide/agent/dispatch';
import type { ActionContext, Dispatcher } from '@turboslide/agent/dispatch';
import { createLiveAdapter } from '@turboslide/agent/window/adapter';
import type { StudioAdapter } from '@turboslide/agent/window/adapter';
import { registerStudioAutomation, viewerActionIds } from '@turboslide/agent/window/registry';
import type { ShellItem, ShellMode, ShellSection } from '@turboslide/chrome/shell-data';
import { DEFAULT_ROOM } from '@turboslide/chrome/room';
import { tipProps } from '@turboslide/chrome/Tooltip';
import type { ShellState } from '@turboslide/chrome/shell-context';
import { usePtShell, usePtStage } from '@turboslide/chrome/shell-context';
import { ViewerShell } from '@turboslide/chrome/ViewerShell';
import type { ActionId } from '@turboslide/schema/actions';
import { BookView } from '@turboslide/viewer/BookView';
import { GridView } from '@turboslide/viewer/GridView';
import { pad2, trimTitle } from '@turboslide/viewer/model';
import type { ViewerDeck } from '@turboslide/viewer/model';
import { currentPlayIndex, playList, stepPlayIndex } from '@turboslide/viewer/present/presentModel';
import { slidesAhead } from '@turboslide/viewer/slide-ahead';
import { Stage } from '@turboslide/viewer/Stage';
import { applyTheme, installThemeBridge, postTheme, readTheme } from '@turboslide/viewer/theme';
import type { Theme } from '@turboslide/viewer/theme';

import { getDeckSlides } from '../rpc/decks';
import { renderSlideImages } from '../rpc/render';
import type { DeckPayload, DeckSlidesPayload, GetDeckInput } from '../server/decks';
import { showStageSize } from './show-stage';
import { deferredSlidesOf, mergeDeferredSlides } from './deferred-slides';
import { Slideshow } from './Slideshow';
import type { SlideshowState } from './Slideshow';
import { useMountEffect } from './useMountEffect';
import { useRoom } from './useRoom';
import { useSlideClock } from './useSlideClock';
import { useStudioSession } from './useStudioSession';

/**
 * The viewer page (SPEC 5.3, 5.5, 6.1): the chrome's ViewerShell around the
 * viewer's Stage, GridView and BookView, fed by the loader's rendered deck.
 * The same component serves /deck/:deckId and /embed/:deckId; `embed` turns
 * the frame protocol on (SPEC 5.3: the gt-theme and gt-deck-slide postMessage
 * protocol and the #NN hash contract are preserved; the studio writes
 * #s/<slideId> as the stable form).
 *
 * The deferred slides (gslides-parity SPEC-4 3.11; VERIFICATION-4 finding 6): the document
 * carries the lead slides' HTML (`LEAD_CARDS`) and `rest` is the request for the other slides'
 * HTML, which the viewer sends to `getDeckSlides` once it has mounted (a GET the CDN keeps under
 * the revision's URL) and merges into the deck when it answers, so the rest of the sidebar's
 * clones and the grid fill in a moment after first paint. Until then those items render with an
 * empty `html`, which the cards draw as the plate (Thumb.tsx, never an empty sheet). The first
 * build streamed the answer inside the document instead (routes/deck.$deckId.tsx says what that
 * cost).
 *
 * The document is the load's (docs/archive/rounds/SYNC.md 3.10 and 4.1; VERIFICATION.md, the sync round's pass 1,
 * F10): the page opens no stream and makes no function request after its load, so a reader here
 * sees a seller's later edit on a reload alone. The live document for a reader who may not edit is
 * the editor page on its viewer floor (/edit/<id> under a viewer grant, whose stream carries the
 * ops to a viewer, SYNC.md 3.7; the verifier read a word there in 0.6 to 1.1 s). Where the Share
 * dialog's Viewer link lands is server/auth/links.ts `landingPath` (SPEC-3 0.13); moving it to
 * the editor page, or giving this page a gated stream, is one decision, recorded with its costs in
 * docs/gslides-parity/sync/build/b5.md under the sync round's fix round (R10).
 */
export type DeckViewerProps = {
  payload: DeckPayload;
  /** the request for the other slides' HTML (SPEC-4 3.11); absent or null for a whole payload */
  rest?: GetDeckInput | null;
  /** ?mode= from the route, ahead of the saved mode */
  mode?: ShellMode;
  /** ?theme= from the route: applied once on mount, ahead of the stored theme */
  theme?: Theme;
  /** ?present=1 from the route: present mode (chrome hidden) on mount */
  present?: boolean;
  /**
   * ?agent=1 from the route (docs/archive/rounds/SYNC.md 3.10): the page attaches a studio session so an agent
   * can drive it; off, the page makes no function request after its load
   */
  agent?: boolean;
  /** the frame protocol for Prototemplate's /deck iframe */
  embed?: boolean;
  onModeChange?: (mode: ShellMode) => void;
};

const MODES: readonly ShellMode[] = ['slide', 'grid', 'book'];

function toSections(deck: ViewerDeck): readonly ShellSection[] {
  const byId = new Map(deck.slides.map((slide) => [slide.id, slide]));
  return deck.sections.map((section) => ({
    id: section.id,
    label: section.name,
    items: section.slideIds.flatMap((id): ShellItem[] => {
      const slide = byId.get(id);
      if (!slide) return [];
      return [
        {
          id: slide.id,
          n: pad2(slide.n),
          title: trimTitle(slide.title),
          kind: slide.kind,
          html: slide.html,
          lint: slide.lint,
        },
      ];
    }),
  }));
}

/**
 * Tells the page around the frame which slide is up (DeckFrame.tsx mirrors it into its address).
 * The target origin is `*`: the embed is framed by Prototemplate and the customer domains the
 * `frame-ancestors` rule of server/headers.ts admits, none of them the studio's own origin, and the
 * message carries a slide number and nothing else (hotfix B request R2; VERIFICATION-3 step 21,
 * share.spec.ts row 3: with `window.location.origin` a parent on another origin received nothing).
 */
function postSlide(n: number): void {
  if (window.parent === window) return;
  try {
    window.parent.postMessage({ type: 'gt-deck-slide', n }, '*');
  } catch {
    // a detached frame: nothing to tell
  }
}

/* the last request for the other slides and its answer (SPEC-4 3.11): the effect below runs
   twice on one mount in development (React's double invocation of effects) and again on a
   remount, and every run of it must cost one request at most, so the promise is kept by its
   request key and reused; one entry, because a page shows one deck at a time and a later deck
   or revision replaces it */
let lastSlides: { key: string; promise: Promise<DeckSlidesPayload | null> } | null = null;

/** The other slides' HTML for a request, fetched once per page for that request. */
function fetchDeckSlides(rest: GetDeckInput): Promise<DeckSlidesPayload | null> {
  const key = JSON.stringify(rest);
  if (lastSlides === null || lastSlides.key !== key) {
    const promise = getDeckSlides({ data: rest });
    lastSlides = { key, promise };
    promise.catch(() => {
      if (lastSlides?.promise === promise) lastSlides = null;
    });
  }
  return lastSlides.promise;
}

export function DeckViewer({
  payload,
  rest,
  mode,
  theme,
  present = false,
  agent = false,
  embed = false,
  onModeChange,
}: DeckViewerProps) {
  const { sprite } = payload;
  /* the other slides once they arrive (SPEC-4 3.11); the server and the first client render agree
     on none, and the request leaves after the mount so the document is the shell and one slide */
  const [deferred, setDeferred] = useState<Readonly<Record<string, string>> | null>(null);
  useEffect(() => {
    if (rest === undefined || rest === null || payload.partial !== true) return;
    let alive = true;
    fetchDeckSlides(rest)
      .then((answer) => {
        /* the answer at the payload's revision or a newer one is merged; a stale one is dropped
           (deferred-slides.ts says why a newer answer is the same deck one checkpoint later) */
        const html = deferredSlidesOf(payload.deck.revision, answer);
        if (alive && html !== null) setDeferred(html);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [rest, payload]);
  const deck = useMemo(() => mergeDeferredSlides(payload.deck, deferred), [payload.deck, deferred]);
  const sections = useMemo(() => toSections(deck), [deck]);
  /* the slideshow's facts (blank slide, laser, full screen) for describe().state while presenting */
  const show = useRef<SlideshowState | null>(null);

  useMountEffect(() => {
    /* the route's theme wins over the stored one, once; the toggle then persists as usual */
    if (theme) applyTheme(theme);
    const stop = installThemeBridge();
    /* a framed deck reports its opening slide so the host's address names it */
    if (embed) {
      const n =
        Number(document.querySelector('.pt-viewer')?.getAttribute('data-index') ?? '-1') + 1;
      if (n > 0) postSlide(n);
      /* and a same-origin host with frames of its own gets the theme, as DeckFrame does on load */
      document
        .querySelectorAll('iframe')
        .forEach((frame) => postTheme(frame.contentWindow, theme ?? 'dark'));
    }
    return stop;
  });

  return (
    <>
      {/* the theme's sprite (63 Heroicons plus gt-mark), once per document, so every <use href="#..."> in the sheets resolves */}
      <div className="ts-sprite" aria-hidden="true" dangerouslySetInnerHTML={{ __html: sprite }} />
      <ViewerShell
        id={`deck:${deck.id}`}
        title={deck.title}
        count={`${deck.slides.length} slides`}
        sections={sections}
        modes={MODES}
        initialMode={mode}
        initialPresent={present}
        thumb="shot"
        keys="paged"
        hash={embed ? 'n' : 'id'}
        onSelect={embed ? (_id, n) => postSlide(n) : undefined}
        onModeChange={onModeChange}
        homeHref={embed ? undefined : '/decks'}
        appearance={payload.theme}
        toolbarSlot={
          <>
            {deck.fallback ? (
              <span
                className="pt-chip"
                {...tipProps({
                  name: 'Fixture',
                  doc: `decks/${deck.fallback} stands in for decks/${deck.id}`,
                })}
              >
                fixture
              </span>
            ) : null}
            {/* no Assist for a reader (docs/archive/rounds/POLISH.md item 115): a viewer cannot write, and the
                button opened nothing; the assistant's sentence for a viewer is the editor's
                viewer floor's (packages/chrome/src/panels/Assist.tsx) */}
          </>
        }
      >
        <StageBridge deck={deck} slideTheme={payload.theme} show={show} />
        <PresentOnLoad on={present} />
        <ViewerOwner deck={deck} attach={agent} show={show} />
      </ViewerShell>
    </>
  );
}

/**
 * ?present=1: present mode on mount, through the shell's own setPresent (the grid hands over to
 * the slide, the list leaves with the chrome), so /deck/<id>?present=1 opens as the presentation
 * the way the P key would. Rendered inside the shell, where its state is in scope.
 */
function PresentOnLoad({ on }: { on: boolean }) {
  const shell = usePtShell();
  const shellRef = useRef(shell);
  shellRef.current = shell;
  useMountEffect(() => {
    if (on) shellRef.current.setPresent(true);
  });
  return null;
}

/**
 * The composition point between the chrome's shell state and the viewer's
 * stage (SPEC 3.3: chrome depends on viewer, never the reverse, so the shell
 * hands its state down as props here). The stage is always mounted so the
 * sheet keeps its fit; the grid and the book mount only while their mode is
 * up (SPEC 5.5: book mode builds lazily on first entry).
 */
function StageBridge({
  deck,
  slideTheme,
  show,
}: {
  deck: ViewerDeck;
  /**
   * The appearance the slides draw in on the stage, the show, the grid and the book: the one the
   * payload rendered them in, the route's `?theme=` else the deck's own (server/decks.ts
   * `loadShaped`). The chrome's Theme button no longer turns them (docs/NEXT.md 4.1.3 item 15;
   * audit-brand-surfaces rank 5: in dark chrome a light deck drew black here and white in the
   * editor).
   */
  slideTheme: Theme;
  show: { current: SlideshowState | null };
}) {
  const shell = usePtShell();
  const { stageSize } = usePtStage();
  const themeNow = slideTheme;
  const slide = deck.slides.find((entry) => entry.id === shell.active) ?? deck.slides[0];
  const cover = deck.room ?? DEFAULT_ROOM;
  useRoom(deck.id, slide?.room ?? cover, cover);
  /* the show runs over the unskipped slides (gslides-parity SPEC 9.2); the audience payload
     already leaves skipped slides out, and a flag the loader keeps is read as well */
  const play = useMemo(() => playList(deck.slides), [deck.slides]);
  /* the show's step (Slideshow fills it): a click plays the slide's next step before it moves on */
  const showStep = useRef<((delta: number) => void) | null>(null);
  /* the viewer's and the embed's slide mode run the slide clock as the show does (HTML-SLIDES-DESIGN
     2.6): the paging keys and a click on the sheet step through a slide's effects, then the
     slides, and back from step 0 lands on the previous slide's end; the show builds its own */
  const viewStep = useRef<(delta: number) => void>(() => undefined);
  const view = useSlideClock({
    scope: () => document,
    slide,
    enabled: !shell.present && shell.mode === 'slide',
  });
  const shellRef = useRef(shell);
  shellRef.current = shell;
  /** Before the shell pages back: the previous slide enters at its end. */
  const enterPrevious = (): void => {
    const now = shellRef.current;
    const previous = now.paged[now.index - 1];
    if (previous !== undefined) view.enter(previous.id, 'end');
  };
  viewStep.current = (delta: number) => {
    const clock = view.clock.current;
    if (clock !== null && (delta > 0 ? clock.next() : clock.back())) return;
    if (delta < 0) enterPrevious();
    shellRef.current.step(delta);
  };
  /* the paging keys of the shell (useShellKeys), read first: this listener registers on mount
     before the shell's own, so a key the clock takes is marked handled and the shell skips it */
  useMountEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const clock = view.clock.current;
      if (clock === null) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return;
      const key = event.key;
      const low = key.length === 1 ? key.toLowerCase() : key;
      const next =
        key === 'ArrowRight' || key === ' ' || key === 'PageDown' || low === 'j' || low === 'l';
      const back =
        key === 'ArrowLeft' ||
        key === 'PageUp' ||
        low === 'k' ||
        low === 'h' ||
        key === 'Backspace';
      if (!next && !back) return;
      if (next ? clock.next() : clock.back()) {
        event.preventDefault();
        return;
      }
      if (back) enterPrevious();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });
  /* a click on the sheet: the next step or slide of the show while presenting, the slide clock and
     the shell's paging otherwise */
  const onStep = (delta: number) => {
    if (!shell.present) {
      viewStep.current(delta);
      return;
    }
    if (showStep.current !== null) {
      showStep.current(delta);
      return;
    }
    const at = currentPlayIndex(deck.slides, play, shell.active);
    const target = play[stepPlayIndex(at, delta, play.length)];
    if (target && target.id !== shell.active) shell.select(target.id);
  };
  return (
    <>
      <Stage
        slide={slide}
        index={Math.max(0, shell.index)}
        total={shell.total}
        /* a show's sheet sits above the bar's row on a short viewport (docs/archive/rounds/POLISH.md item 98) */
        stageSize={shell.present ? showStageSize(stageSize) : stageSize}
        mode={shell.mode}
        present={shell.present}
        narrow={shell.narrow}
        theme={themeNow}
        dir={shell.dir ?? 'next'}
        onStep={onStep}
        {...(deck.band === undefined ? {} : { band: deck.band })}
        palette={deck.palette}
        /* the next move's slides, the way the keys page: the play list in a show */
        ahead={slidesAhead(shell.present ? play : deck.slides, shell.active, shell.dir ?? 'next')}
      />
      {shell.present ? (
        <Slideshow
          deckId={deck.id}
          slides={play}
          activeId={shell.active}
          theme={themeNow}
          onGoto={shell.select}
          onExit={() => shell.setPresent(false)}
          say={shell.say}
          stepRef={showStep}
          onState={(state) => {
            show.current = state;
          }}
        />
      ) : null}
      {shell.mode === 'grid' ? (
        <GridView
          deck={deck}
          active={shell.active}
          theme={themeNow}
          onSelect={(id) => {
            shell.setMode('slide');
            shell.select(id);
          }}
        />
      ) : null}
      {shell.mode === 'book' ? (
        <BookView
          deck={deck}
          active={shell.active}
          theme={themeNow}
          isMode
          onSelect={shell.select}
          onOpen={(id) => {
            shell.setMode('slide');
            shell.select(id);
          }}
          lead={`${deck.slides.length} ${deck.slides.length === 1 ? 'slide' : 'slides'} in ${deck.sections.length} ${deck.sections.length === 1 ? 'section' : 'sections'}. Read it top to bottom, or click a page to open it as a slide.`}
          meta={[
            { key: 'Sections', value: String(deck.sections.length) },
            { key: 'Slides', value: String(deck.slides.length) },
            { key: 'Revision', value: `r${deck.revision}` },
          ]}
        />
      ) : null}
    </>
  );
}

/**
 * The viewer as a window API owner (SPEC 7.4: "the viewer in each mode (view.*, render.slide,
 * render.sheet)") and an attached studio session (MILESTONES M4 item 1): view.goto, view.mode,
 * view.theme and view.present run against the shell, render.slide through the render worker's
 * server function, and describe().state reports the deck facts. The marker element is the owner;
 * the session hook polls the server for commands (`deck_goto_slide` over /mcp) and answers them
 * through this handle. The owner is registered on every viewer page, so the window API works for
 * a script in the page; the session attaches only when the address carries `?agent=1`
 * (docs/archive/rounds/SYNC.md 3.10), on /deck and in the embed frame alike, so a show or a colleague's view
 * costs no function request after its load and a host page drives a plain frame through the
 * frame protocol.
 */
function ViewerOwner({
  deck,
  attach,
  show,
}: {
  deck: ViewerDeck;
  attach: boolean;
  show: { current: SlideshowState | null };
}) {
  const shell = usePtShell();
  const shellRef = useRef<ShellState>(shell);
  shellRef.current = shell;
  const [ownerEl, setOwnerEl] = useState<HTMLElement | null>(null);
  const live = useRef(createLiveAdapter(viewerAdapter(deck, shellRef, show)));
  live.current.update(viewerAdapter(deck, shellRef, show));
  useLayoutEffect(() => {
    if (!ownerEl) return;
    return registerStudioAutomation(live.current.adapter, ownerEl);
  }, [ownerEl]);
  useStudioSession({ deckId: deck.id, author: 'viewer', enabled: attach });
  return <span ref={setOwnerEl} className="ts-owner" data-owner="viewer" data-active="true" />;
}

function viewerAdapter(
  deck: ViewerDeck,
  shellRef: { current: ShellState },
  show: { current: SlideshowState | null },
): StudioAdapter {
  const dispatcher: Dispatcher = createDispatcher();
  const context: ActionContext = { author: { kind: 'human', name: 'viewer' } };
  const on = <T,>(id: ActionId, run: (input: T) => Promise<unknown> | unknown): void => {
    dispatcher.register(id, (input) => run(input as T));
  };
  /* the view.* outputs: exactly the view state the action table declares (viewStateSchema) */
  const viewState = () => {
    const shell = shellRef.current;
    const slideId = shell.active || deck.slides[0]?.id || '';
    const n = deck.slides.find((slide) => slide.id === slideId)?.n ?? 1;
    return { slideId, n, mode: shell.mode, theme: readTheme(), present: shell.present };
  };
  /* describe().state: the view state plus, while presenting, the show's facts (gslides-parity
     SPEC 9.2): the blank slide up, the laser pointer and full screen */
  const showFacts = () => {
    const showing = shellRef.current.present ? show.current : null;
    return showing
      ? { blank: showing.blank, laser: showing.laser, fullscreen: showing.fullscreen }
      : {};
  };
  on<{ slideId: string }>('view.goto', (input) => {
    if (!deck.slides.some((slide) => slide.id === input.slideId)) {
      throw new RangeError(`No slide "${input.slideId}"`);
    }
    const shell = shellRef.current;
    if (shell.mode === 'grid') shell.setMode('slide');
    shell.select(input.slideId);
    return {
      ...viewState(),
      slideId: input.slideId,
      n: deck.slides.find((slide) => slide.id === input.slideId)?.n ?? 1,
    };
  });
  on<{ mode: ShellMode }>('view.mode', (input) => {
    shellRef.current.setMode(input.mode);
    return { ...viewState(), mode: input.mode };
  });
  on<{ theme: Theme }>('view.theme', (input) => {
    applyTheme(input.theme);
    return { ...viewState(), theme: input.theme };
  });
  on<{ on: boolean }>('view.present', (input) => {
    shellRef.current.setPresent(input.on);
    return { ...viewState(), present: input.on };
  });
  on<{ slideIds: 'all' | string[]; themes?: Theme[]; scale?: 1 | 2 }>('render.slide', (input) =>
    renderSlideImages({
      deckId: deck.id,
      slideIds: input.slideIds,
      ...(input.themes !== undefined ? { themes: input.themes } : {}),
      ...(input.scale !== undefined ? { scale: input.scale } : {}),
    }),
  );
  return {
    owner: 'viewer',
    actions: viewerActionIds(),
    invoke: (action, input) => {
      if (!viewerActionIds().includes(action)) {
        throw new RangeError(
          `The viewer owner does not expose "${action}"; open /edit/${deck.id} for it.`,
        );
      }
      return dispatcher.dispatch(action, input ?? {}, context);
    },
    state: () => ({ deckId: deck.id, revision: deck.revision, ...viewState(), ...showFacts() }),
  };
}
