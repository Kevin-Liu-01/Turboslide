import type { Theme } from '@turboslide/viewer/theme';

// The print page's search params (gslides-parity SPEC 6.8): ?theme, ?layout=notes and
// ?skipped=1. A module without 'use client', so the server part reads the theme from it.

export type PrintLayout = 'slides' | 'notes';

export type PrintSearch = { theme?: Theme; layout?: PrintLayout; skipped?: 1 };

function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

export function validatePrintSearch(search: Record<string, unknown>): PrintSearch {
  const out: PrintSearch = {};
  if (isTheme(search.theme)) out.theme = search.theme;
  if (search.layout === 'notes') out.layout = 'notes';
  if (search.skipped === 1 || search.skipped === '1' || search.skipped === true) out.skipped = 1;
  return out;
}
