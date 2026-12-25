// The link doors (docs/SPEED.md "Decks shared by link"; migrations/0007_link_doors.sql). A share
// link's page posts its token here and gets the deck's first slide back without waking a function
// of the app. The app decides: it closes a deck's doors before every write that can end access and
// refuses the write when the close is not confirmed, and it opens them again with a view it made
// from a fresh read of the access record. The rules the database keeps, each in one transaction:
//
// - a close deletes the view and the links, raises the generation and places a hold;
// - a view is kept only under the generation its maker began with, and never under a hold, so a
//   view that was being made while access changed is refused;
// - a view answers only for a stored, unexpired link, for at most LINK_VIEW_MAX_AGE_MS, and only
//   when it was made after the `doorsFrom` flag and realtime is on. Turning realtime off is the
//   first step of a rollback, and the app rolled back to may close no door.
//
// The token arrives in a body, because every address is logged, and is hashed at once.
import { tokenHash } from '@turboslide/identity/access';
import {
  DOORS_FROM_FLAG,
  LINK_HOLD_MS,
  LINK_VIEW_MAX_AGE_MS,
  LINK_VIEW_MAX_CHARS,
} from '@turboslide/realtime/doors';
import type { LinkDoor, LinkDoorKeep, LinkDoorState } from '@turboslide/realtime/doors';
import { SHARE_TOKEN_PATTERN } from '@turboslide/schema/access';

const HASH = /^sha256:[0-9a-f]{64}$/;
const HOLD = /^[0-9a-f-]{36}$/;
/** More live links than this on one deck and it keeps no view. */
const LINKS_MAX = 200;

/** Whether the database has no doors yet: nothing is kept, so nothing can answer. */
function isUnset(error: unknown): boolean {
  return error instanceof Error && error.message.includes('no such table: link_');
}

/** The view a token opens, as the JSON text the app stored, or null. */
export async function openDoor(
  db: D1Database,
  token: string,
  now = Date.now(),
): Promise<string | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  try {
    const row = await db
      .prepare(
        `SELECT d.view AS view FROM link_doors l JOIN link_decks d ON d.deck_id = l.deck_id
         WHERE l.hash = ?1 AND (l.expires_at IS NULL OR l.expires_at > ?2)
           AND d.view IS NOT NULL AND d.made_at > ?3
           AND d.made_at > COALESCE((SELECT CAST(v AS INTEGER) FROM rt_flags WHERE k = ?4), 0)
           AND EXISTS (SELECT 1 FROM rt_flags WHERE k = 'realtime' AND v = 'on')`,
      )
      .bind(tokenHash(token), now, now - LINK_VIEW_MAX_AGE_MS, DOORS_FROM_FLAG)
      .first<{ view: string }>();
    return row?.view ?? null;
  } catch (error) {
    if (isUnset(error)) return null;
    throw error;
  }
}

/** Ends every view and link of a deck. `hold` keeps new ones out until `liftHold` or its end. */
export async function closeDoors(
  db: D1Database,
  deckId: string,
  hold: string | null,
  now = Date.now(),
): Promise<void> {
  const statements = [
    db
      .prepare(
        `INSERT INTO link_decks (deck_id, gen) VALUES (?1, 1)
         ON CONFLICT (deck_id) DO UPDATE
         SET gen = gen + 1, view = NULL, revision = NULL, made_at = NULL`,
      )
      .bind(deckId),
    db.prepare('DELETE FROM link_doors WHERE deck_id = ?1').bind(deckId),
    db.prepare('DELETE FROM link_holds WHERE until <= ?1').bind(now),
  ];
  if (hold !== null)
    statements.push(
      db
        .prepare('INSERT INTO link_holds (id, deck_id, until) VALUES (?1, ?2, ?3)')
        .bind(hold, deckId, now + LINK_HOLD_MS),
    );
  try {
    await db.batch(statements);
  } catch (error) {
    if (!isUnset(error)) throw error;
  }
}

/** Ends one write's hold; the others of the deck stand. */
export async function liftHold(db: D1Database, deckId: string, hold: string): Promise<void> {
  try {
    await db
      .prepare('DELETE FROM link_holds WHERE id = ?1 AND deck_id = ?2')
      .bind(hold, deckId)
      .run();
  } catch (error) {
    if (!isUnset(error)) throw error;
  }
}

const HELD = 'EXISTS (SELECT 1 FROM link_holds WHERE deck_id = ?1 AND until > ?2)';

/** The state a maker of a view starts from, or null without the tables. */
export async function doorState(
  db: D1Database,
  deckId: string,
  now = Date.now(),
): Promise<LinkDoorState | null> {
  try {
    const [, read] = await db.batch<{
      gen: number;
      held: number;
      revision: number | null;
      made_at: number | null;
    }>([
      db.prepare('INSERT OR IGNORE INTO link_decks (deck_id, gen) VALUES (?1, 1)').bind(deckId),
      db
        .prepare(
          `SELECT gen, revision, made_at, ${HELD} AS held FROM link_decks WHERE deck_id = ?1`,
        )
        .bind(deckId, now),
    ]);
    const row = read?.results[0];
    if (row === undefined) throw new Error('the deck has no door row after its insert');
    return { gen: row.gen, held: row.held === 1, revision: row.revision, madeAt: row.made_at };
  } catch (error) {
    if (isUnset(error)) return null;
    throw error;
  }
}

/** Keeps a view and the links that open it. False when the deck was closed or held meanwhile. */
export async function keepView(
  db: D1Database,
  deckId: string,
  keep: LinkDoorKeep,
  now = Date.now(),
): Promise<boolean> {
  const current = `EXISTS (SELECT 1 FROM link_decks WHERE deck_id = ?1 AND gen = ?3) AND NOT ${HELD}`;
  try {
    const [kept] = await db.batch([
      /* a commit's own drawing may be newer than the one its maker read */
      db
        .prepare(
          `UPDATE link_decks SET
             view = CASE WHEN view IS NOT NULL AND revision > ?4 THEN view ELSE ?5 END,
             revision = CASE WHEN view IS NOT NULL AND revision > ?4 THEN revision ELSE ?4 END,
             made_at = ?2
           WHERE deck_id = ?1 AND gen = ?3 AND NOT ${HELD}`,
        )
        .bind(deckId, now, keep.gen, keep.revision, keep.view),
      db
        .prepare(`DELETE FROM link_doors WHERE deck_id = ?1 AND ${current}`)
        .bind(deckId, now, keep.gen),
      ...keep.links.map((link) =>
        db
          .prepare(
            `INSERT OR REPLACE INTO link_doors (hash, deck_id, expires_at)
             SELECT ?4, ?1, ?5 WHERE ${current}`,
          )
          .bind(deckId, now, keep.gen, link.hash, link.expiresAt),
      ),
    ]);
    return (kept?.meta.changes ?? 0) > 0;
  } catch (error) {
    if (isUnset(error)) return false;
    throw error;
  }
}

/** Replaces the drawing of a view that stands, after an edit. It opens no door and extends none. */
export async function redrawView(
  db: D1Database,
  deckId: string,
  revision: number,
  view: string,
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE link_decks SET view = ?3, revision = ?2
         WHERE deck_id = ?1 AND view IS NOT NULL AND revision < ?2`,
      )
      .bind(deckId, revision, view)
      .run();
  } catch (error) {
    if (!isUnset(error)) throw error;
  }
}

// ---------------------------------------------------------------------------------------------
// The bearer routes' bodies, `POST /links/decks/:id/<verb>`

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isView = (value: unknown): value is string =>
  typeof value === 'string' && value !== '' && value.length <= LINK_VIEW_MAX_CHARS;

function linkOf(value: unknown): LinkDoor | null {
  if (typeof value !== 'object' || value === null) return null;
  const hash: unknown = Reflect.get(value, 'hash');
  const expiresAt: unknown = Reflect.get(value, 'expiresAt');
  if (typeof hash !== 'string' || !HASH.test(hash)) return null;
  return expiresAt === null || isCount(expiresAt) ? { hash, expiresAt } : null;
}

const answer = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** One bearer call of the app, already admitted by the router; 404 for a verb it does not know. */
export async function serveDoors(
  db: D1Database,
  deckId: string,
  verb: string,
  body: unknown,
): Promise<Response> {
  const field = (name: string): unknown =>
    typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined;
  const invalid = () => answer({ error: 'invalid' }, 400);
  switch (verb) {
    case 'close':
    case 'lift': {
      const hold = field('hold');
      if (typeof hold !== 'string' || !HOLD.test(hold)) return invalid();
      await (verb === 'close' ? closeDoors(db, deckId, hold) : liftHold(db, deckId, hold));
      return answer({ ok: true });
    }
    case 'begin': {
      const state = await doorState(db, deckId);
      return state === null ? answer({ error: 'unset' }, 503) : answer(state);
    }
    case 'keep': {
      const [gen, revision, view, rows] = [
        field('gen'),
        field('revision'),
        field('view'),
        field('links'),
      ];
      if (!isCount(gen) || !isCount(revision) || !isView(view)) return invalid();
      if (!Array.isArray(rows) || rows.length === 0 || rows.length > LINKS_MAX) return invalid();
      const links = rows.map(linkOf).filter((link) => link !== null);
      if (links.length !== rows.length) return invalid();
      const kept = await keepView(db, deckId, { gen, revision, links, view });
      return kept ? answer({ ok: true }) : answer({ error: 'closed' }, 409);
    }
    case 'redraw': {
      const [revision, view] = [field('revision'), field('view')];
      if (!isCount(revision) || !isView(view)) return invalid();
      await redrawView(db, deckId, revision, view);
      return answer({ ok: true });
    }
    default:
      return answer({ error: 'not_found' }, 404);
  }
}
