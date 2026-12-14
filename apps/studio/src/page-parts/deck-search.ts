import type { ShellMode } from '@turboslide/chrome/shell-data';
import type { Theme } from '@turboslide/viewer/theme';

import { agentSessionRequested } from '../components/agent-search';

// The viewer's search params (SPEC 3.4, 6.1), shared by /deck and /embed and read on both sides:
// ?mode=slide|grid|book and ?theme=light|dark reproduce a view, ?present=1 opens the deck in
// present mode (chrome hidden), ?p=<token> is the published player (gslides-parity SPEC-3 6.4)
// and ?agent=1 attaches a studio session (docs/archive/rounds/SYNC.md 3.10).

export type DeckSearch = { mode?: ShellMode; theme?: Theme; present?: 1; p?: string; agent?: 1 };

/** The published token's grammar, the one `getDeck` validates (`publishToken`). */
export const PUBLISH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

function isMode(value: unknown): value is ShellMode {
  return value === 'slide' || value === 'grid' || value === 'book';
}

function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

export function validateDeckSearch(search: Record<string, unknown>): DeckSearch {
  const out: DeckSearch = {};
  if (isMode(search.mode)) out.mode = search.mode;
  if (isTheme(search.theme)) out.theme = search.theme;
  if (search.present === 1 || search.present === '1' || search.present === true) out.present = 1;
  if (typeof search.p === 'string' && PUBLISH_TOKEN_PATTERN.test(search.p)) out.p = search.p;
  if (agentSessionRequested(search)) out.agent = 1;
  return out;
}

/** A page's `searchParams` as one value per key (the first, where a key repeats). */
export function firstValues(
  search: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(search)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) out[key] = first;
  }
  return out;
}

/**
 * Whether a load's refusal is the 410 of a revoked publish token (`getDeck` throws `DeniedError`
 * with the body `{ error: 'gone' }`).
 */
export function isNoLongerPublished(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if ((error as { status?: unknown }).status === 410) return true;
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && /"error":"gone"/.test(message);
}
