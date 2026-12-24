import {
  DECK_THEME_KEY,
  THEME_KEY,
  applyTheme,
  applyThemeToTree,
  readTheme,
  writeThemeColor,
} from '@turboslide/viewer/theme';
import type { Theme } from '@turboslide/viewer/theme';

/** The storage key of the interface's appearance: light, dark or match (gslides-parity SPEC 1.4). */
export const APPEARANCE_STORAGE = 'ts-chrome-appearance';

/**
 * The interface's appearance: light, dark, or match (the presentation's own) once the person
 * picked one, else `system`, the operating system's, which nothing stores, so every page follows
 * the system until the person decides. A stored gt-theme is an explicit choice too.
 */
export type Appearance = 'light' | 'dark' | 'match' | 'system';

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readAppearance(): Appearance {
  const saved = load(APPEARANCE_STORAGE);
  if (saved === 'light' || saved === 'dark' || saved === 'match') return saved;
  const theme = load(THEME_KEY);
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

/** The operating system's appearance, light when the browser cannot say. */
export function systemTheme(): Theme {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Draws a theme on the document without storing it (applyTheme stores gt-theme). */
export function showTheme(theme: Theme): void {
  if (readTheme() === theme) return;
  document.documentElement.dataset.theme = theme;
  writeThemeColor(theme);
  applyThemeToTree(document, theme);
}

/**
 * The person's pick, on this page at once and in this browser from now on. `system` forgets the
 * stored choice, the interface's own and the theme's dual key. `matched` is the presentation's
 * appearance, what Match draws.
 */
export function chooseAppearance(value: Appearance, matched: Theme): void {
  try {
    if (value === 'system') {
      for (const key of [APPEARANCE_STORAGE, THEME_KEY, DECK_THEME_KEY])
        localStorage.removeItem(key);
    } else localStorage.setItem(APPEARANCE_STORAGE, value);
  } catch {
    /* private mode: the choice holds for this page */
  }
  if (value === 'system') showTheme(systemTheme());
  else applyTheme(value === 'match' ? matched : value);
}
