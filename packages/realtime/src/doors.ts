// The link doors (docs/SPEED.md "Decks shared by link"): what the realtime Worker holds so that a
// share link shows its first slide without a function of the app. The Worker reads and stores
// (apps/realtime-worker/src/doors.ts), the app decides who may open what and draws
// (apps/studio/src/server/link-doors.ts), and the opening page reads the view
// (apps/studio/src/page-parts/open-page.tsx). The shapes both sides name are here. No `node:`.

/** The version of a view's markup. A page draws no view of another version. */
export const LINK_VIEW_FORMAT = 2;

/** What every holder of a live link may see of the deck before the server answers. */
export type LinkView = {
  format: typeof LINK_VIEW_FORMAT;
  title: string;
  /** the hue and the chroma the interface takes from the slide (docs/redesign/WASH.md 2) */
  room: { h: number; c: number };
  /** the first shown slide in its sheet, as the editor's stage draws it */
  html: string;
  /**
   * the `linkMark` of every live link that lets its holder edit, whose page keeps the inspector's
   * column, among random ones, so a holder learns about their own link alone; absent in a view an
   * app from before the marks made
   */
  edits?: string[];
};

/** A link's short mark in a view, from its stored hash (`sha256:` and 64 hex digits). */
export const linkMark = (hash: string): string => hash.slice(7, 15);

/** A view longer than this is not kept, and the link opens without one. */
export const LINK_VIEW_MAX_CHARS = 600_000;

/** One live link of a deck, as the Worker stores it. The hash is `tokenHash` of the token. */
export type LinkDoor = { hash: string; expiresAt: number | null };

/** What the app reads before it makes a view (`POST /links/decks/:id/begin`). */
export type LinkDoorState = {
  /** goes up with every close; a view is kept only under the generation it was begun with */
  gen: number;
  /** a write that can end access is in progress, or its end was not reported */
  held: boolean;
  /** the revision of the view that stands, and when its access was last read; null without one */
  revision: number | null;
  madeAt: number | null;
};

export type LinkDoorKeep = { gen: number; revision: number; links: LinkDoor[]; view: string };

/** How long a hold stands when nothing lifts it: longer than any write of the app runs. */
export const LINK_HOLD_MS = 10 * 60_000;

/** How long after its access was read a view may answer. */
export const LINK_VIEW_MAX_AGE_MS = 24 * 60 * 60_000;

/** The `rt_flags` row: a view made at or before this time (epoch ms) is not answered. */
export const DOORS_FROM_FLAG = 'doorsFrom';

/**
 * On `access-changed`: the app closed the deck's doors itself, before its write. An app from
 * before the doors sends none, and the Worker closes them.
 */
export const DOORS_CLOSED_HEADER = 'x-turboslide-doors-closed';
