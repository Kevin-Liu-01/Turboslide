import { useSyncExternalStore } from 'react';

import {
  DEFAULT_LOOK,
  INSPECTOR_FROM_PX,
  LINK_PANEL_ATTRIBUTE,
  LOOK_STORAGE,
  readLook,
  stampLook,
} from './look';
import type { Look } from './look';

// The page's look as a store (docs/redesign/WASH.md 8): the record, its choices and its stamps are
// look.ts, which the boot script shares and which therefore imports nothing.

/* the store: one look per page, read on the first ask */
let current: Look | null = null;
let watching = false;
const listeners = new Set<() => void>();

function load(): Look {
  if (current !== null) return current;
  /* a look kept here is this page's copy: another tab's change replaces it, whoever is watching */
  if (!watching) window.addEventListener('storage', onStorage);
  watching = true;
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(LOOK_STORAGE);
  } catch {
    /* a storage that refuses to answer keeps the defaults for this page */
  }
  current = readLook(saved);
  return current;
}

function publish(next: Look): void {
  current = next;
  stampLook(next);
  for (const listener of listeners) listener();
}

/** The look of this page now; the defaults on the server. */
export function lookNow(): Look {
  return typeof window === 'undefined' ? DEFAULT_LOOK : load();
}

/** True when Customize keeps the inspector open and the window has a column for it. */
export function inspectorStays(): boolean {
  return lookNow().inspectorOpen === 'always' && window.innerWidth >= INSPECTOR_FROM_PX;
}

/** True when a share link's page has drawn the first slide without a column for the inspector. */
export function inspectorStartsShut(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute(LINK_PANEL_ATTRIBUTE) === '0'
  );
}

/** Changes the look, on this page at once and in this browser from now on. */
export function setLook(change: Partial<Look>): void {
  const next = { ...load(), ...change };
  try {
    window.localStorage.setItem(LOOK_STORAGE, JSON.stringify(next));
  } catch {
    /* the change holds for this page */
  }
  publish(next);
}

/** Back to the default look. */
export function resetLook(): void {
  try {
    window.localStorage.removeItem(LOOK_STORAGE);
  } catch {
    /* the change holds for this page */
  }
  publish(DEFAULT_LOOK);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== LOOK_STORAGE) return;
  current = null;
  publish(load());
}

/** The page's look, live. */
export function useLook(): Look {
  return useSyncExternalStore(subscribe, load, () => DEFAULT_LOOK);
}

/** Where the menus stand: a panel behind one key, or a row under the band. */
export function useMenusLayout(): Look['menus'] {
  return useSyncExternalStore(
    subscribe,
    () => load().menus,
    () => DEFAULT_LOOK.menus,
  );
}

/**
 * The toolbar's controls as the person arranged them: the hidden ones left out, and the ones they
 * moved in their order. A control the order does not name (one a later version adds) stands after
 * the control it follows in the product's own order. Dividers belong to the product's order, so an
 * order of one's own has none.
 */
export function arrangeTools<T extends { control: string; dividerBefore?: true }>(
  controls: readonly T[],
  look: Pick<Look, 'hiddenTools' | 'toolOrder'>,
): T[] {
  const shown = orderTools(controls, look.toolOrder).filter(
    (control) => !look.hiddenTools.includes(control.control),
  );
  if (shown.every((control, i) => i === 0 || before(controls, shown[i - 1], control))) return shown;
  return shown.map((control) => {
    if (control.dividerBefore === undefined) return control;
    const { dividerBefore: _, ...rest } = control;
    return rest as T;
  });
}

const before = <T>(controls: readonly T[], a: T | undefined, b: T): boolean =>
  a === undefined || controls.indexOf(a) < controls.indexOf(b);

/** The controls in the person's order, hidden ones included: what Customize lists. */
export function orderTools<T extends { control: string }>(
  controls: readonly T[],
  order: readonly string[],
): T[] {
  const named = order.flatMap((id) => controls.filter((control) => control.control === id));
  if (named.length === 0) return [...controls];
  const out = [...named];
  controls.forEach((control, i) => {
    if (named.includes(control)) return;
    const previous = controls[i - 1];
    out.splice(previous === undefined ? 0 : out.indexOf(previous) + 1, 0, control);
  });
  return out;
}
