import { useSyncExternalStore } from 'react';

import { DEFAULT_LOOK, INSPECTOR_FROM_PX, LOOK_STORAGE, readLook, stampLook } from './look';
import type { Look } from './look';

// The page's look as a store (docs/redesign/WASH.md 8): the record, its choices and its stamps are
// look.ts, which the boot script shares and which therefore imports nothing.

/* the store: one look per page, read on the first ask */
let current: Look | null = null;
const listeners = new Set<() => void>();

function load(): Look {
  if (current !== null) return current;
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
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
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
