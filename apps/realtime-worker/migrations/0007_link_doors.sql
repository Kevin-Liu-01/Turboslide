-- The link doors (docs/SPEED.md "Decks shared by link"; src/doors.ts): what lets a share link show
-- its first slide without a function of the app. `link_decks` holds one row per deck, never deleted
-- because its generation must never repeat: `gen` goes up with every close, `view` is the drawing
-- or null, `made_at` is when the app last read the deck's access record for it. `link_doors` holds
-- one row per live link, by the token's hash and never the token. `link_holds` holds one row per
-- write in progress that can end access. Applied by `realtime-env.mjs worker-migrate
-- [--env preview]` before the Worker that reads them is deployed; without the tables no view is
-- kept or answered and a link opens as before.
CREATE TABLE IF NOT EXISTS link_decks (deck_id TEXT PRIMARY KEY, gen INTEGER NOT NULL, revision INTEGER, view TEXT, made_at INTEGER);
CREATE TABLE IF NOT EXISTS link_doors (hash TEXT PRIMARY KEY, deck_id TEXT NOT NULL, expires_at INTEGER);
CREATE INDEX IF NOT EXISTS link_doors_deck ON link_doors (deck_id);
CREATE TABLE IF NOT EXISTS link_holds (id TEXT PRIMARY KEY, deck_id TEXT NOT NULL, until INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS link_holds_deck ON link_holds (deck_id);
