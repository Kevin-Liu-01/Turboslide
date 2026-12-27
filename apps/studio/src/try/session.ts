import type { DialogId } from '@turboslide/chrome/editor-shell';
import { TAB_ONLY } from '@turboslide/chrome/menus/strings';
import { assignHueSlot, hueFor, isHueSlot } from '@turboslide/identity/hues';
import type { HueSlot } from '@turboslide/identity/hues';
import { labelFor } from '@turboslide/identity/labels';
import { MOTION, easeCss } from '@turboslide/theme/scale';

import { bindEditorBackend } from '../editor/backend';
import { createEditorController } from '../editor/controller';
import type { EditorController } from '../editor/controller';
import type { EditorDeck } from '../server/write';
import { createRunner } from './agents';
import type { AgentHandle, Runner } from './agents';
import {
  TRY_READY,
  TRY_THEMED,
  framingWindow,
  isTryChapter,
  isTryPress,
  isTryTheme,
  isTryVisible,
  topWindow,
} from './frame';
import type { TryPressed } from './frame';
import { createGuests } from './guests';
import type { GuestHandle, Guests } from './guests';
import { HERO_ASSET_BASE, heroDocument } from './hero-deck';
import { REVIEW } from './script';
import type { AgentKey } from './script';
import { createStory, isStorySlide } from './story';
import type { Story } from './story';
import { createTabBackend } from './tab-backend';
import type { TabPerson, TabRoom } from './tab-backend';
import { tryVisitor } from './visitor';
import type { TryVisitor } from './visitor';

/**
 * One visit of the live editor (docs/SITE.md C.1): the tab backend bound for the document, the
 * hero deck in a fresh tab room, the visitor under a generated label, Claude Code and Codex as
 * headless editor controllers on the same room (D4), the runner, and the frame protocol. Made once
 * by the /try page before the editor mounts.
 */

/** The dialogs that need the server (docs/SITE.md D10): opening one says the tab's sentence. */
const TAB_ONLY_DIALOGS: readonly DialogId[] = [
  'open',
  'importSlides',
  'makeCopy',
  'share',
  'publish',
  'download',
  'downloadPdf',
  'downloadOptions',
  'saveAsTemplate',
  'tailor',
  'logo',
  'agentAccess',
  'imageByUrl',
  'signIn',
  'profile',
  'avatarBuilder',
];

export type TrySession = {
  payload: EditorDeck;
  visitor: TabPerson;
  room: TabRoom;
  runner: Runner;
  view: TryVisitor;
  guests: Guests;
  /** the chapters (story.ts), played on the page's `ts-try:chapter` */
  story: Story;
  /** a press on an avatar of the page's title (components/site/try-frame.ts `ts-try:press`) */
  press: (who: TryPressed) => void;
  /** EditorRoot's controller, once made */
  attachVisitor: (controller: EditorController) => void;
  /** starts the agents and the frame protocol; answers the disposer */
  start: () => () => void;
};

function randomHex(bytes: number): string {
  const out = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(out);
  return Array.from(out, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * How long the frame keeps the title slide, the Earth, on stage with the agents posed on it before
 * they start (Kevin's choice of 2026-10-17: about 4 s; it was 1.2 s). The agents' first step moves
 * the visitor's stage at once, so this is the Earth's time on stage. A press on Claude Code or
 * Codex starts them sooner.
 */
const OPENING_HOLD_MS = 4000;

/** The agents of the hero, with the hues of the title's agents stack (components/site/copy.ts). */
const TRY_AGENTS: Readonly<Record<AgentKey, TabPerson>> = {
  claude: {
    author: { kind: 'agent', name: 'Claude Code', principalId: 'agent:claude-code' },
    role: 'editor',
    trust: 'agent',
    hue: 6,
    brand: 'claude-code',
  },
  codex: {
    author: { kind: 'agent', name: 'Codex', principalId: 'agent:codex' },
    role: 'editor',
    trust: 'agent',
    hue: 3,
    brand: 'codex',
  },
};

/**
 * The agents of the title that are not at work in the editor: pressed, each joins for a short
 * visit and leaves a comment on the slide the visitor is looking at (guests.ts), in the hue of
 * its avatar in the title.
 */
const GUEST_AGENTS: Readonly<Record<'openclaw' | 'hermes', TabPerson & { comment: string }>> = {
  openclaw: {
    author: { kind: 'agent', name: 'OpenClaw', principalId: 'agent:openclaw' },
    role: 'editor',
    trust: 'agent',
    hue: 2,
    brand: 'openclaw',
    comment: 'Checked this slide against the source data.',
  },
  hermes: {
    author: { kind: 'agent', name: 'Hermes', principalId: 'agent:hermes' },
    role: 'editor',
    trust: 'agent',
    hue: 4,
    brand: 'hermes',
    comment: 'Read this slide. No changes are needed.',
  },
};

/** The principal id of a person of the title's people stack, from their generated name. */
function guestPrincipal(name: string): string {
  return `guest:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

function createTrySession(options: { win: Window; still: boolean }): TrySession {
  const { win } = options;
  const deckId = `try-${randomHex(6)}`;
  const principalId = `anon_${globalThis.crypto.randomUUID()}`;
  /* the visitor's controller, once EditorRoot made it (attachVisitor) */
  let visitorController: EditorController | null = null;
  const visitor: TabPerson = {
    author: { kind: 'human', name: labelFor(principalId), principalId },
    role: 'owner',
    trust: 'label',
    hue: 1,
  };
  const { backend, room, payloadFor, join, say } = createTabBackend({
    deckId,
    document: heroDocument(deckId),
    assetBase: HERO_ASSET_BASE,
    people: [visitor, TRY_AGENTS.claude, TRY_AGENTS.codex],
    tabOnly: {
      sentence: TAB_ONLY.sentence,
      dialogs: TAB_ONLY_DIALOGS,
      action: { label: TAB_ONLY.action, run: () => topWindow(win).location.assign('/new') },
    },
    /* a page of this presentation (Print, the viewer, the presenter) reads it from the server,
       so it answers the sentence; any other page loads around the frame */
    openPage: (path, newTab) => {
      if (path.includes(`/${deckId}`)) {
        visitorController?.say(TAB_ONLY.sentence);
        return;
      }
      if (newTab) win.open(path, '_blank', 'noopener');
      else topWindow(win).location.assign(path);
    },
  });
  bindEditorBackend(backend);

  const controllers = new Map<AgentKey, EditorController>();
  /** a headless editor controller of one person on the tab room, the way the agents work */
  const controllerFor = (person: TabPerson) => {
    const controller = createEditorController({
      deckId,
      author: person.author,
      payload: payloadFor(person),
      backend,
    });
    const adapter = controller.editorAdapter();
    return {
      controller,
      invoke: async (action: string, input: unknown): Promise<unknown> => {
        if (adapter.invoke === undefined) throw new Error('the editor adapter answers no action');
        return adapter.invoke(action, input);
      },
      present: (state: Parameters<AgentHandle['present']>[0]): void =>
        controller.reportPresence({
          slideId: state.slideId,
          pointer: state.pointer,
          selection: state.selection,
          drag: state.drag,
          pointerOn: true,
        }),
    };
  };
  const handleOf = (key: AgentKey): AgentHandle => {
    const { controller, invoke, present } = controllerFor(TRY_AGENTS[key]);
    controllers.set(key, controller);
    return {
      invoke,
      present,
      say: (words) => say(TRY_AGENTS[key].author.principalId, words),
      document: () => controller.getSnapshot().document,
      revision: () => {
        const snap = controller.getSnapshot();
        return Math.max(snap.serverRevision, snap.document.deck.revision, snap.sync?.revision ?? 0);
      },
    };
  };
  const view = tryVisitor({ room, principalId, win });
  const reducedMotion = (): boolean => win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* one handle per agent, so the hero's loop and the story's chapters drive the same controllers */
  const handles = { claude: handleOf('claude'), codex: handleOf('codex') };
  const runner = createRunner({ agents: handles, review: REVIEW, visitor: view, reducedMotion });
  /* made after the guests and the press below, which a chapter uses */
  let story: Story | null = null;
  /** the hue slots the room's live rows hold, as the visitor's roster tells them (1 to 6) */
  const heldHues = (): HueSlot[] =>
    (visitorController?.getSnapshot().roster ?? [])
      .map((row) => row.hueSlot + 1)
      .filter((slot): slot is HueSlot => isHueSlot(slot));
  /** a guest of the title's stacks: a person under their generated name, or OpenClaw or Hermes */
  const guestPeople = new Map<string, TabPerson>();
  const guestFor = (key: string): TabPerson | undefined => guestPeople.get(key);
  const guests = createGuests({
    join: (key): GuestHandle => {
      const person = guestFor(key);
      if (person === undefined) throw new RangeError(`${key} is not a guest of the title`);
      join(person);
      const { controller, invoke, present } = controllerFor(person);
      controller.start();
      const principal = person.author.principalId;
      return {
        invoke,
        present,
        say: (words) => say(principal, words),
        leave: () => {
          say(principal, null);
          controller.stop();
        },
      };
    },
    visitor: view,
    document: () => room.server.document(),
    /* the hero's loop runs, or the story's third chapter hosts the visits while it is paused */
    open: () => !runner.state().paused || story?.hosting() === true,
    reducedMotion,
    onArrive: (key) => pulse(key),
  });

  /**
   * The press answer the page sees (docs/SITE.md B): the chip of the person or agent in the title
   * row and their pointer, caret flag or outline flash once in their hue; under reduced motion the
   * ring shows and fades without spreading and the pointer does not grow.
   */
  const pulse = (principalId: string, tries = 20): void => {
    const row = visitorController
      ?.getSnapshot()
      .roster.find((entry) => entry.principalId === principalId);
    if (row === undefined) {
      if (tries > 0) win.setTimeout(() => pulse(principalId, tries - 1), 100);
      return;
    }
    const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hue = isHueSlot(row.hueSlot + 1) ? hueFor(row.hueSlot + 1) : 'currentColor';
    const marked = [...win.document.querySelectorAll<HTMLElement>('[data-client]')].filter(
      (el) => el.dataset.client === row.clientId,
    );
    for (const el of marked) {
      if (typeof el.animate !== 'function') continue;
      /* the motion scale's view length on the house curve (docs/REBUILD.md 2.3); reduced motion
         shows the ring for that length and moves nothing */
      if (el.classList.contains('ts-presence-chip'))
        el.animate(
          still
            ? [{ boxShadow: `0 0 0 3px ${hue}` }, { boxShadow: '0 0 0 3px transparent' }]
            : [{ boxShadow: `0 0 0 0 ${hue}` }, { boxShadow: '0 0 0 9px transparent' }],
          { duration: MOTION.viewInMs, easing: easeCss() },
        );
      else if (!still) {
        const target = el.querySelector<SVGElement>('svg') ?? el;
        target.animate([{ scale: '1' }, { scale: '1.35' }, { scale: '1' }], {
          duration: MOTION.viewInMs,
          easing: easeCss(),
        });
      }
    }
  };

  /* the opening hold's timer, while the agents wait on the title slide (OPENING_HOLD_MS) */
  let opening: number | undefined;
  const begin = (): void => {
    if (opening !== undefined) win.clearTimeout(opening);
    opening = undefined;
    runner.start();
  };

  const press = (who: TryPressed): void => {
    if (who.kind === 'agent') {
      if (who.brand === 'claude-code' || who.brand === 'codex') {
        const key: AgentKey = who.brand === 'codex' ? 'codex' : 'claude';
        // a press ends the opening hold: the agents start and the pressed one steps now
        if (opening !== undefined) begin();
        runner.nudge(key);
        pulse(TRY_AGENTS[key].author.principalId);
        return;
      }
      const guest = GUEST_AGENTS[who.brand];
      guestPeople.set(guest.author.principalId, guest);
      guests.visit({ key: guest.author.principalId, kind: 'agent', comment: guest.comment });
      return;
    }
    const principal = guestPrincipal(who.name);
    if (!guestPeople.has(principal))
      guestPeople.set(principal, {
        author: { kind: 'human', name: who.name, principalId: principal },
        role: 'editor',
        trust: 'label',
        hue: assignHueSlot(who.hue, heldHues()),
      });
    guests.visit({ key: principal, kind: 'person' });
  };

  const told = createStory({
    /* the hero's loop: a chapter pauses it, and back at rest it runs (started now if a chapter
       named on the frame's ready had kept the opening hold from starting it) */
    main: {
      pause: () => runner.pause(),
      resume: () => {
        runner.resume();
        if (!options.still) begin();
      },
    },
    runner: (script) =>
      createRunner({
        agents: handles,
        script,
        visitor: view,
        ownSlide: isStorySlide,
        reducedMotion,
      }),
    tidy: handles.claude,
    visitor: {
      goto: (slideId) => view.goto(slideId),
      present: (on) => {
        void visitorController?.invoke('view.present', { on }).catch(() => undefined);
      },
    },
    visit: (visit) => press(visit),
    hush: () => {
      say(TRY_AGENTS.claude.author.principalId, null);
      say(TRY_AGENTS.codex.author.principalId, null);
    },
    rest: () => {
      for (const controller of controllers.values())
        controller.reportPresence({
          pointer: undefined,
          selection: undefined,
          drag: undefined,
          pointerOn: false,
        });
    },
    setTimeout: (run, ms) => win.setTimeout(run, ms),
    clearTimeout: (id) => win.clearTimeout(id),
  });
  story = told;

  /** the agents' first pose on the title slide: the poster's still, and the first live frame */
  const pose = (): void => {
    say(TRY_AGENTS.claude.author.principalId, 'writing the lead');
    say(TRY_AGENTS.codex.author.principalId, 'checking the title');
    controllers.get('claude')?.reportPresence({
      slideId: 'title',
      pointer: { x: 820, y: 600 },
      selection: { blockIds: ['lead'], caret: { blockId: 'lead', path: '/text', offset: 45 } },
      pointerOn: true,
    });
    controllers.get('codex')?.reportPresence({
      slideId: 'title',
      pointer: { x: 1000, y: 420 },
      selection: { blockIds: ['heading'] },
      pointerOn: true,
    });
  };

  /* the theme the page around the frame last heard of (`ts-try:themed`) */
  let toldTheme = room.server.document().deck.theme;
  /** The page's covers put the deck in a theme as the visitor, so Undo takes it back. */
  const put = async (theme: string): Promise<void> => {
    const deck = room.server.document().deck;
    if (deck.theme === theme) {
      toldTheme = theme;
      framingWindow(win)?.postMessage({ type: TRY_THEMED, theme }, win.location.origin);
      return;
    }
    const snap = visitorController?.getSnapshot();
    if (snap === undefined) return;
    const baseRevision = Math.max(snap.serverRevision, snap.document.deck.revision, deck.revision);
    await visitorController?.invoke('deck.set', { path: '/theme', value: theme, baseRevision });
  };
  /* one after the other, so two covers pressed in one breath end on the second */
  let turning = Promise.resolve();
  const retheme = (theme: string): void => {
    turning = turning.then(() => put(theme)).catch(() => undefined);
  };

  const start = (): (() => void) => {
    for (const controller of controllers.values()) controller.start();
    const parent = framingWindow(win);
    /* the editor a page frames keeps its toolbar clear (presence.css) */
    if (new URLSearchParams(win.location.search).has('frame'))
      win.document.documentElement.dataset.framed = '';
    const onMessage = (event: MessageEvent): void => {
      if (event.origin !== win.location.origin || event.source !== parent) return;
      if (isTryVisible(event.data)) {
        runner.setOnScreen(event.data.visible);
        told.setOnScreen(event.data.visible);
      }
      if (isTryPress(event.data)) press(event.data.who);
      if (isTryTheme(event.data)) retheme(event.data.theme);
      if (isTryChapter(event.data)) {
        /* a chapter's frame: the chapter pauses the hero's loop, so the opening hold never starts
           it (a started loop waits on its gate the whole time the chapter plays) */
        if (event.data.chapter !== 0 && opening !== undefined) {
          win.clearTimeout(opening);
          opening = undefined;
        }
        told.set(event.data.chapter);
      }
    };
    const onVisibility = (): void => {
      const visible = win.document.visibilityState === 'visible';
      runner.setVisible(visible);
      told.setVisible(visible);
    };
    win.addEventListener('message', onMessage);
    win.document.addEventListener('visibilitychange', onVisibility);
    onVisibility();
    /* every theme the deck takes, by a cover, the Theme panel, an undo or an agent: the page
       hears it once the editor has drawn it */
    const leaveThemes = room.channel.subscribe(deckId, (event) => {
      if (event.type !== 'op') return;
      win.requestAnimationFrame(() =>
        win.requestAnimationFrame(() => {
          const { theme } = room.server.document().deck;
          if (theme === toldTheme) return;
          toldTheme = theme;
          parent?.postMessage({ type: TRY_THEMED, theme }, win.location.origin);
        }),
      );
    });
    /* ready once the editor drew its filmstrip, every dithered picture drew its first frame (until
       then it shows its continuous source, dither-runtime.ts) and the visitor's roster holds both
       agents */
    let readyTimer: ReturnType<typeof setInterval> | undefined;
    const startedAt = Date.now();
    readyTimer = setInterval(() => {
      const roster = visitorController?.getSnapshot().roster ?? [];
      const agents = roster.filter((row) => row.kind === 'agent').length;
      const drawn = win.document.querySelector('.ts-filmstrip .ts-card') !== null;
      const dithered = [...win.document.querySelectorAll('[data-dither-state="live"]')].every(
        (root) => root.querySelector('canvas.picture-dither:not([hidden])') !== null,
      );
      if ((drawn && dithered && agents >= 2) || Date.now() - startedAt > 10_000) {
        if (readyTimer !== undefined) clearInterval(readyTimer);
        readyTimer = undefined;
        pose();
        parent?.postMessage({ type: TRY_READY }, win.location.origin);
        if (!options.still) opening = win.setTimeout(begin, OPENING_HOLD_MS);
      }
    }, 100);
    return () => {
      if (readyTimer !== undefined) clearInterval(readyTimer);
      if (opening !== undefined) win.clearTimeout(opening);
      opening = undefined;
      void told.stop();
      void runner.stop();
      guests.stop();
      leaveThemes();
      win.removeEventListener('message', onMessage);
      win.document.removeEventListener('visibilitychange', onVisibility);
      view.dispose();
      for (const controller of controllers.values()) controller.stop();
      room.stop();
    };
  };

  return {
    payload: payloadFor(visitor),
    visitor,
    room,
    runner,
    view,
    guests,
    story: told,
    press,
    attachVisitor(controller) {
      visitorController = controller;
      view.attach(controller);
    },
    start,
  };
}

let made: TrySession | null = null;

/**
 * The document's one session: React's development mode runs a state initializer twice, and the
 * backend binds once per document, so the /try page asks for the session here.
 */
export function trySession(options: { win: Window; still: boolean }): TrySession {
  made ??= createTrySession(options);
  return made;
}
