// The Download dialog's estimate of the time left in a batched export (gslides-parity SPEC-2 8.1
// item 4). It sits apart from plan.ts so the page that shows the estimate does not load the deck
// schema (and zod) that the plan's arithmetic needs (docs/rebuild/lane-3.md, /decks script size).

/**
 * The seconds left after `done` of `total` slides, from the measured batch times (SPEC-2 8.1
 * item 4: recomputed after every batch); null before the first batch has finished.
 */
export function secondsLeft(
  done: number,
  total: number,
  batchMs: ReadonlyArray<{ slides: number; ms: number }>,
): number | null {
  const slides = batchMs.reduce((n, row) => n + row.slides, 0);
  const ms = batchMs.reduce((n, row) => n + row.ms, 0);
  if (slides === 0 || ms === 0) return null;
  return Math.max(0, ((total - done) * ms) / slides / 1000);
}

/** The estimate as the sentence prints it, rounded to the half minute as SPEC 6.7 does. */
export function leftWords(seconds: number): string {
  const halves = Math.max(1, Math.round(seconds / 30));
  const minutes = halves / 2;
  if (minutes < 1) return 'half a minute';
  if (minutes === 1) return '1 minute';
  if (Number.isInteger(minutes)) return `${minutes} minutes`;
  return `${Math.floor(minutes)} and a half minutes`;
}
