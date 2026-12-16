// The one notice of the document (docs/REBUILD.md 2.4 G7): a single line with at most one action,
// shown in the one `role="status"` region (Snackbar.tsx), leaving after NOTICE_HOLD_MS unless it is
// an error, which stays until it is dismissed or replaced. Plain module state, so every surface
// of a page (the editor shell, the viewer, a dialog, the slideshow, /decks) writes to the same
// region and a new notice replaces the one on screen instead of stacking a second plate. Undo over
// confirm: a destructive action acts at once and offers its Undo here (`product-vocabulary`
// "Undo over confirm"; Recordly study R8).

/** How long a notice holds, unless it is an error or its caller asks for another hold. */
export const NOTICE_HOLD_MS = 4000;

export type NoticeAction = { label: string; run: () => void };

/** `error` stays on screen until it is dismissed or another notice replaces it. */
export type NoticeTone = 'status' | 'error';

export type Notice = { id: number; text: string; tone: NoticeTone; action?: NoticeAction };

export type NotifyOptions = {
  action?: NoticeAction | undefined;
  tone?: NoticeTone;
  /** the hold in ms; NOTICE_HOLD_MS when absent, and none for an error */
  hold?: number;
};

type Listener = () => void;

let current: Notice | null = null;
let count = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let hold = NOTICE_HOLD_MS;
let paused = false;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener();
}

function clearTimer(): void {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

function arm(): void {
  clearTimer();
  if (current === null || current.tone === 'error' || paused || !Number.isFinite(hold)) return;
  const id = current.id;
  timer = setTimeout(() => dismissNotice(id), hold);
}

/** Shows one line, replacing the notice on screen, and returns its id. */
export function notify(text: string, options: NotifyOptions = {}): number {
  count += 1;
  const tone = options.tone ?? 'status';
  current =
    options.action === undefined
      ? { id: count, text, tone }
      : { id: count, text, tone, action: options.action };
  hold = options.hold ?? NOTICE_HOLD_MS;
  arm();
  emit();
  return count;
}

/** Takes the notice down: the one with `id`, or whichever is on screen when no id is given. */
export function dismissNotice(id?: number): void {
  if (current === null || (id !== undefined && current.id !== id)) return;
  clearTimer();
  current = null;
  paused = false;
  emit();
}

/**
 * Holds the notice while the pointer rests on it or the focus is inside it (a person reading or
 * reaching for Undo); the hold starts again from the top when they leave.
 */
export function pauseNotice(pause: boolean): void {
  paused = pause;
  arm();
}

export function currentNotice(): Notice | null {
  return current;
}

export function subscribeNotice(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The region: one per document. Every surface that can stand alone (the editor shell in a test,
// the viewer, the slideshow, a page) mounts one, and the oldest mounted draws while the others
// stay empty, so a page never shows two.

const regions: number[] = [];
let regionCount = 0;

/** Registers a mounted region; returns its id and the function that unregisters it. */
export function registerRegion(): { id: number; release: () => void } {
  regionCount += 1;
  const id = regionCount;
  regions.push(id);
  emit();
  return {
    id,
    release: () => {
      const at = regions.indexOf(id);
      if (at >= 0) regions.splice(at, 1);
      emit();
    },
  };
}

/** The region that draws the notice: the oldest still mounted. */
export function drawingRegion(): number | null {
  return regions[0] ?? null;
}

/** Clears the module's state between tests. */
export function resetNoticesForTests(): void {
  clearTimer();
  current = null;
  paused = false;
  hold = NOTICE_HOLD_MS;
  regions.length = 0;
  emit();
}
