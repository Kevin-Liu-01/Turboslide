# Speed and backend plan

Kevin, 2026-12-24: "is there are new browser hardware or acceleration we can do? redesign the
internals to make it 100x faster too and make the backend much better".

Branch `claude/speed-backend`, cut from `62fcee464`, the commit production serves. The redesign on
`claude/redesign-ui` owns `packages/viewer`, `packages/chrome` and the editor's UI files.

## Baseline, 2026-12-24

Plain GETs from Kevin's Mac to `https://www.turboslide.com`, one at a time, load average 5 to 8.
Times are to the last byte of the document unless the row says otherwise. They leave out drawing.
Each row is one to three readings, so the rows show the size of the problem, not a percentile.

| Request                                                          | Time                              |
| ---------------------------------------------------------------- | --------------------------------- |
| `/deck/gt-brand`, first request of the run                       | 11,567 ms (first byte 7,200 ms)   |
| `/deck/gt-brand`, about two minutes after the last visit         | 4,798 ms                          |
| `/deck/gt-brand`, 65 s after the last visit                      | 5,275 ms                          |
| `/deck/gt-brand`, 22 s after the last visit, open answer expired | 1,356 ms                          |
| `/deck/gt-brand`, repeated at once                               | 318 to 435 ms                     |
| `/present/gt-brand`, first, then repeated                        | 3,996 ms, then 518 to 671 ms      |
| `/decks`, first, about two minutes idle, repeated                | 1,763 ms, 1,816 ms, 211 to 233 ms |
| `/home`, first, then repeated                                    | 1,816 ms, then 84 to 170 ms       |
| `/api/health`, first, then repeated                              | 1,723 ms, then 122 to 187 ms      |
| A script of 12 to 230 KB from the CDN                            | 15 to 84 ms                       |

The same commit under `next start` on this Mac, tmp store (files on disk), three fresh processes:
the first `/deck/gt-brand` took 260 to 294 ms and later ones 21 to 24 ms. `/home` was requested
first in each process, so its 308 to 753 ms holds the process's own start.

What the readings support:

- The wait is on the server. The same code opens the deck in 0.3 s cold when its files are local.
- `/home` is prerendered and still waited 1.8 s, because `src/proxy.ts` runs for every page address
  and its function was asleep. The function's trace is 91.5 MB, 36 MB of it `apps/studio/public`.
- The deck page wakes a second function after the proxy's. Its trace is 227.9 MB, 68 MB of it
  Chromium, which the page does not use to show a deck.
- The proxy's deck check reads the access record and opens the deck's store before the first byte.
  A mirror that holds nothing made 56 store calls for a deck of 1,000 records
  (`docs/performance.md` section 10).
- Not proven: that the 4 s wait after about a minute is a new function instance.

Decoded script per route, from the feel run of 2026-12-16 (not read again today): `/new` 3,033 KB
against a target of 1,600, `/deck` 2,524 against 900, `/present` 1,618 against 900, `/decks` 700
against 400, `/home` 620 against 150. Clicks already draw in the next frame on desktop.

Not measured yet, because the redesign session holds the browser on this Mac: save, a second person
seeing an edit, the editor on a large deck, export, and phone width.

## Step 1: what the wait is made of

Read on 2026-12-24 with the studio's own functions over the in-memory Blob fake, 100 ms added to
every store call, one fresh process per row. A round is a set of calls made at once, so the rounds
are the wait and the calls are the bill.

| Cold read                                              | Before               | After             |
| ------------------------------------------------------ | -------------------- | ----------------- |
| The deck check before the page, `gt-brand`             | 5 calls, 5 rounds    | 3 calls, 3 rounds |
| The page's own read, `gt-brand`                        | 5 calls, 5 rounds    | 3 calls, 3 rounds |
| The deck check, a deck of 1,000 records                | 59 calls, 9 rounds   | 4 calls, 4 rounds |
| The page's own read, a deck of 1,000 records           | 59 calls, 9 rounds   | 4 calls, 4 rounds |
| A whole open of the 1,000 record deck, making the copy | 118 calls, 18 rounds | 8 calls, 5 rounds |

The two functions each kept their own mirror, so a cold open paid both reads in turn. The last
row's "after" is one instance doing both halves; two instances add the page's own first reads.

The rest is code. In a fresh process on this Mac the proxy's bundle loads in 113 to 125 ms and its
first `/home`, which reads nothing, takes 208 to 278 ms more; its second takes 1 to 2 ms. So a
sleeping proxy put 330 to 400 ms of loading in front of a static page here, and more on a smaller
machine. Not proven: the real time of one Blob call and how much slower Vercel loads the same code.

## Step 1: the design

The smallest change that can pass is to need no function at all on the second open, and to make the
first one short.

- **Site pages** leave the proxy. Their inline scripts are constants, so `next.config.ts` writes
  the same headers with hashes in place of the nonce.
- **Docs pages and decks anyone may open** go to a route handler, whose answer Vercel's CDN keeps
  (`server/page-copy.ts`; the proxy's own answers cannot be kept). The handler reads the page as a
  stranger, with a secret nonce, and admits by hash only the scripts that carry it.
- **A copy ends when the deck changes.** It is tagged with the deck. A share, trash or delete write
  deletes the tag before it stores anything and is refused if that fails; a commit deletes it after
  (`server/shared-copy.ts`). Nothing is kept for a restricted, trashed or missing deck, or for an
  address with a publish token.
- **One object behind a view**: the manifest's head and the snapshot it names, with no mirror. A
  deck in the middle of an edit has no snapshot yet and is opened as before.
- **What stays on the proxy**: `/new`, `/decks`, `/signin`, the editor, the embed, present and
  print, every other spelling of an address (another case, a trailing slash, an encoded letter),
  client navigations, and the readers of link cards, for whom Next writes a different head.
  `/` still redirects to `/new`, so the front door is not faster yet.

An open deck's page no longer sets the identity cookie; the first call the page makes does. It also
no longer asks a signed in person the merge question, which every other deck's page still asks.

Limits: a copy is per region and per deployment and the CDN may drop one that is rarely read, so the
first open in a region after a deploy or a change still wakes a function. A write made straight on
the Blob store deletes nothing, and its copies last at most a day. The handler's function is as large as the
page's (225 MB), so a copy's first making is still a cold start.

Measured under `next start` on this Mac with a tmp store, `/home` requested first in each fresh
process, six processes, load average 11 to 18:

| Request, to the last byte             | Before        | After         |
| ------------------------------------- | ------------- | ------------- |
| `/home`, first request of the process | 308 to 753 ms | 178 to 462 ms |
| `/deck/gt-brand`, first               | 260 to 294 ms | 260 to 616 ms |
| `/deck/gt-brand`, later               | 21 to 24 ms   | 23 to 53 ms   |

There is no CDN in front of `next start`, so an open deck is no faster here. The 462, 616 and 53 ms
readings are one process of the six; the other five stayed at 178 to 261, 260 to 288 and 23 to 30.
With the deck requested first in the process instead, it took 367 to 503 ms in four processes; that
order was not read before the change. The gain is the open that no longer reaches a function, which only a deployment can show.

## Step 1: measured on a preview, 2026-12-25

One private preview of `eda6d4f06`, plain GETs from Kevin's Mac to the last byte. For the idle row
six copies of the example deck's page (one address and five query strings) were made, both origins
were left alone for 610 s, and each address was opened once on a new connection.

| Open                                    | Production (`62fcee464`)                        | Preview                                |
| --------------------------------------- | ----------------------------------------------- | -------------------------------------- |
| `/deck/gt-brand` after ten idle minutes | 12,965 ms (one reading)                         | 90 to 156 ms, six of six, all CDN hits |
| `/deck/gt-brand` repeated at once       | 329 to 574 ms                                   | 48 to 122 ms                           |
| `/deck/gt-brand`, a copy's first making | none is kept                                    | 7,329 ms asleep, 876 to 2,968 ms awake |
| `/home` after ten idle minutes          | 115 ms, right after a deck open woke the server | 112 ms                                 |
| `/docs` after ten idle minutes          | 356 ms, the same                                | 92 ms                                  |
| `/present/gt-brand` after the same wait | not read                                        | 6,318 ms: this step does not cover it  |

The 300 ms rule passes for the document. Drawing was not timed.

**What an open deck is.** Only general access `open` is kept. The product no longer makes one: a new
deck is `restricted`, and Anyone with the link is `link`, a token exchanged for a grant on the
visitor's cookie. In practice step 1 covers the seed deck `gt-brand` and any stored record still
marked `open`. A deck shared by link still wakes a function: a scratch deck's link visitor waited
1,828 and 4,913 ms, then 321 and 404 ms. A shared deck's open is therefore the next thing to make
fast.

**Privacy**, with two blank scratch decks on the preview, both removed by id: a stranger got 404 with
`private, no-store` and no viewer while the deck was restricted, shared by link, restricted again,
trashed and deleted. The restrict, trash and delete writes were accepted, so each request had the
purge call. A visitor whose link was revoked still got the deck in the body of a 404 for 1.8 s, gone
at 3.5 s: `BLOB_ACCESS_TTL_MS` keeps an access record for 5 s on each instance, as production does.

**An edit clears a kept copy.** On 2026-12-25 one line of the preview's own `gt-brand` was edited
and put back (revisions 26 to 28), with the page's copy kept before each write. The preview's deck
documents are a separate store: its deck list differs from production's.

| Write | Old copy still served after the save's answer | First right open asked | It arrived | Wrong opens after it |
| ----- | --------------------------------------------- | ---------------------- | ---------- | -------------------- |
| Edit  | two opens, the last at 0.13 s                 | 0.25 s                 | 6.4 s      | 0 in 12 s            |
| Undo  | one open, at once                             | 0.13 s                 | 1.7 s      | 0 in 12 s            |

A second address of the page (`?i=1`) and the other slides' answer were cleared too. The visitor
who opens a deck first after an edit waits while the page is made (6.2 s and 1.6 s here); the next
ones got it in 17 to 54 ms. All 85 slides ended equal to the start, and production's deck did not
change.

**Not proven on Vercel:** that restricting, trashing or deleting a deck removes a copy that exists,
since no scratch deck can be made `open` and `gt-brand` cannot be made `open` again. Those writes
delete the same tag as an edit, before the write and again after it, and are refused when the first
delete fails; `page-copy.test.ts` covers that order and the share and deletion refusals against a
stand-in CDN. Also not proven: that a delete reaches every region, since every read here came from
one machine in the western United States; the preview's page in a browser. Every inline script of the
five kept pages is admitted by its hash.

The hosted smoke without the bearer passes 53 of 53. Two rows changed after its first runs. The one
for `/Deck/<deck>` expected the proxy's nonce, but the platform's rewrite minds no case, so the
handler answers it: the same policy by hashes and the same tag, since the id keeps its case
(`/deck/GT-BRAND` is 404 and not kept). The one for the copy judged the second read, which missed
once in some thirty, and now judges the fourth. The rows that need the bearer were not run, because
one adds a picture to the shared public store.

**Browser specs**, `next start` with the file store, this branch and then `62fcee464` on the same
Mac: security, viewer, present, share, roles, enforce, home and the core docs, present and share
specs. Eight tests fail on both for the same reasons. Three failed here alone: two expected the old
headers of an open deck's page and a docs page and now state the new ones, and
`realtime.departed-guest.name-stable` failed once and then passed three of three. All eight tests of
`security.spec.ts` pass.

## Decks shared by link: the design

Kevin, 2026-12-25: "yes make decks shared by link fast next".

A share link `/s/<token>` is answered by a function that finds the link, writes the visitor's grant
and redirects to `/edit/<id>` for every role (`/deck/<id>?present=1` for a Present link). The
editor's page then wakes two more. The link times in the section above were read at `/deck/<id>`,
which a shared link does not open, so they are not the baseline of this one.

The CDN copies of step 1 do not fit. They are keyed by the address, so each token would be its own
copy in each region, the first open would always miss, and the server cannot fill them ahead: it
stores a hash of the token. So the copy moves to the realtime Worker, which does not sleep.

**How a link opens**

1. `/s/<token>` as a browser's navigation is a redirect of the CDN's to `/open#<token>`. A browser
   sends no fragment, so `/open` is one page for every link and is kept as the docs pages are. Any
   other request, a link card's reader included, takes the old route.
2. The page's first script takes the token out of the address, keeps it in this tab's
   `sessionStorage` until the deck is open, so that a reload works, and posts it to the Worker.
3. The Worker hashes the token and answers the link's **view**: the deck's title and the drawing of
   its first shown slide. The script draws it where the editor's sheet will stand. A deck whose first
   slide has a picture that only this app can serve, or a drawing too large for the Worker, has no
   view, and the skeleton stands until step 4.
4. At the same time the page posts the token to `/s/open`, which does what `/s/<token>` did: the
   same fresh lookup, the same grant and the same cookies, the identity of a first visit included.
   Then the page reads the deck as the editor does, the editor replaces the drawing, the address
   becomes `/edit/<id>` and the tab forgets the token.

A view holds what every holder of a live link may see and nothing about the visitor, so a viewer, a
commenter, an editor and a signed in person get the same one. The role, the tools, the notes and the
other slides come from step 4 alone, for the caller's own cookie.

The slide's size depends on one fact about the link: an editor on a wide window has the inspector's
column beside it. So a view carries a short mark of every link that lets its holder edit, padded with
random ones to a multiple of eight, and the script looks for its own link's mark. A holder learns
nothing about the other links. With a mark the slide is drawn beside the column. Without one it has
the whole width, and a person who can edit all the same starts with the inspector shut.

**What the Worker holds**, in its D1 database: a row per deck (a generation, the view and its
revision), a row per live link (the token's hash, the deck, the expiry) and a row per write in
progress (a hold). The token is held nowhere. It travels in a request's body, because the Worker logs
every address, and in the fragment. Vercel's own log of `/s/<token>` shows it, as today.

**How access ends.** Every write that can end a stranger's access already passes one function,
`purgedWrite`: a share write, the trash, a deletion and a replaced bundle.

1. Before the write, the server closes the deck at the Worker in one transaction: the view and the
   link rows are deleted, the generation goes up and a hold is placed.
2. **If the Worker does not confirm the close, the write is refused** and the person sees the error.
   Nothing is stored as restricted, revoked, trashed or deleted while a view may still answer.
3. After the write, the server lifts its own hold and makes a new view if a link may still open the
   deck.
4. A view is stored only with the generation read before the server read the access record past every
   cache, and never under a hold. A view being made during the write is therefore refused.
5. A write that failed, or a lost answer, leaves the hold. It ends by itself after ten minutes, longer
   than any write runs. Until then the link opens the slow way.

The Worker itself refuses a link past its expiry, and any view older than a day. "May this link read"
is the product's own `authorize`, asked for a stranger who holds that link and nothing else.

**After an edit** the server draws the first slide again and replaces the view, so the next visitor
does not wait. If that fails it tries once more after five seconds, and then the old drawing can show
for the moment before the editor replaces it, until the next edit or visit renews it. An older
revision never replaces a newer one.

**What ends every view at once**: one row, `doorsFrom`, in the Worker's flags. Views made before that
time are not answered. The `htmlBlocks` switch raises it. A Worker rolled back to a version without
these routes answers 404 to a close, and then the server raises the row before the write, so a view
cannot return with the next version. An older app over a new Worker does not know the close, so the
Worker also closes a deck when the app reports a change of access or removes the deck, and
turning realtime off, the first step of the rollback, stops every view.

**What does not end a view**: an access change that does not pass this app's own servers, which means
a script that writes straight to the live site's private store. It tells no Worker, so a link turned
off that way keeps showing its first slide for up to a day, or until the deck's access next changes
through the app. The copies of step 1 have the same limit. A preview cannot cause this: its decks,
access records and links are in its own store, `turboslide-private-preview`, and it shares only the
public picture store with the live site (`docs/hosting.md` section 10).

**Left out, as changes of their own**

- The two to three and a half seconds in which a person already inside a deck is still served after
  losing access. That is the five second memory of an access record on each server
  (`BLOB_ACCESS_TTL_MS`). It is not a kept copy, and shortening it adds a store read to every request.
- The slow first open after an edit of an open deck such as `gt-brand`. Links do not have it.
- The tools and the other slides still wait for the server, which can be asleep.

## Decks shared by link: built and tested on this Mac, 2026-12-25

On the live site since 2026-12-26 (last section). It needed, in this order, the Worker's D1 migration `0007_link_doors.sql`
and a Worker deploy, then the app. `/open` learns the Worker's address when it is built, so
`TURBOSLIDE_ROOM_HOST` is set for the build. A rollback turns realtime off first or raises
`doorsFrom`.

`/open` and the docs pages change only with a deployment, and the CDN keys its copies by deployment,
so these copies are now kept for a year instead of a day.

**How access ends** (`apps/studio/src/server/link-doors.test.ts`, over the real access store and deck
collection on the Blob fake, the real Worker client and the Worker's own rules on SQLite): a link
turned off, a link replaced, a deck restricted, trashed and deleted each end the view before the
change is stored. A close the Worker does not confirm refuses all of them. A view being made while
the link is turned off is refused, and a write that fails leaves the doors shut. An editor's link and
a viewer's link give two visitors their own cookies and roles, and the server's answer holds no token.

**In a browser**, a production build and the Worker under `wrangler dev`, with scratch decks removed
by id:

- The first slide drew at 60 ms and the editor at 178 ms, where nothing sleeps. The slide and its
  heading stood on the same pixels before and after, with no layout shift, in light and dark.
- The token was in one address, the link's own. It was in no answer of the app, and after the deck
  opened it was not in the address, the page, its storage or its script.
- The viewer and editor links kept their roles over a reload, and a Present link landed on the show.
- A reload before the deck was open opened it. With the Worker unreachable the link opened too, as a
  skeleton first.
- After turning the viewer link off, the Worker refused it at once, its earlier visitor was out and
  the other link still opened. Restricting and trashing refused every link at once.
- The next visitor saw an edit in the first drawing.

- Viewer, commenter and editor links each gave their own role, and a signed in person kept the
  commenter's over a reload. Turning the link off ended it for that person, and replacing a link
  ended it for its earlier visitor and its old address.

The question a signed in person answers about this browser's own decks is asked only on a hosted
deployment, so a test with a hosted identity covers it (`auth/merge.test.ts`) and no browser did.

**The trash** now shuts out everyone a link brought, whoever opened the deck earlier included, and a
restore brings the same links back (Kevin, 2026-12-25; the rule is in `docs/security.md` section 15).

**The other checks**: the unit suite, the Worker's 126 tests, types, format and the client bundle
check pass. Of the accounts, roles, share, security, enforce, sync, realtime and docs specs, the four
that took `/open` for the deck now wait past it and pass, and so does `authz.link-grants` run alone.
The specs that still fail on this branch fail on main too. They stop the later link specs of
`roles.spec.ts` and `share.spec.ts` from running on either, and the seeded link specs of
`accounts.spec.ts` skip themselves, so the browser checks above stand in for them.

Pictures on the Blob store were not in a drawing: a local deck's pictures come from the app, so the
copy of the GT template opened with a skeleton.

## Decks shared by link: measured on a preview, 2026-12-25

One private preview of `e9608739e`, with the preview's Worker and accounts database (migration 0007).
It ran beside the step 1 preview of `eda6d4f06`, whose link code is the live site's, over the same
decks. The live site was not measured, because a scratch deck there would write to it. Each visit was
a new browser profile on this Mac, on one blank deck's viewer link. Times are from the click.

| Visit                      | First slide, new    | First slide, live's code  | Editor ready, new         | Editor ready, live's code |
| -------------------------- | ------------------- | ------------------------- | ------------------------- | ------------------------- |
| Ten idle minutes, 3 pauses | 531, 399, 543 ms    | 7,469, 6,827, 6,797 ms    | 5,608, 5,593, 5,859       | 7,572, 7,017, 6,930       |
| Unused for a day           | not measured        | 7,608 ms                  | not measured              | 7,699                     |
| Repeated, 6 visits         | 320 to 649, mid 392 | 1,204 to 1,743, mid 1,442 | 1,362 to 5,147, mid 1,602 | 1,288 to 1,844, mid 1,525 |

- After ten idle minutes the first slide is 13 times sooner (medians). The editor is ready 1.4 s sooner.
- On a repeat the first slide is 3.7 times sooner and the editor is no sooner. The first of the new
  preview's repeats still woke a function: 5,147 ms.
- After a pause the editor waits for two calls in a row, `/s/open` (2.7 s) and `readEditorDeck`
  (2.5 to 2.7 s). Both are one call now, in the next section.
- The CDN answered the `/s/` redirect without a function, first byte 50 to 124 ms.

**Access ending on Vercel**, with blank decks removed by id. A link turned off, a link replaced, a
deck restricted, trashed and deleted:

- The early slide was refused at the first request after each write was answered (126 to 166 ms).
- The earlier visitor's own requests were refused, except one sent within 423 ms of turning a link
  off: a function instance keeps an access record for up to 5 s, as on the live site.
- Opening the deck again showed no slide. A new visit to the link showed none after a link was
  turned off or replaced, a restriction and the trash. For a deleted deck the Worker refused the
  link, but the wait for You need access was longer than the check, so its last page was not seen.
- A restore brought the same link's first slide back in 485 ms, and the earlier visitor in 3 s.
- An open tab closed by itself in 6 to 10 s where the socket or one tier served it. It stayed open
  past 75 s after a link was turned off, a link was replaced and the trash in one run: the preview's
  Worker cannot pass the preview's login wall, so instances disagreed on the realtime tier, and the
  tab dropped the ticket route's 404. It could read nothing new. Fixed after the build
  (`editor/transport.ts` `readTier`), and tested on this Mac only.

**Found on the way**

- A room ticket outlived the access it was given for by up to 10 minutes. The deck's object now
  refuses one signed before access changed (`docs/security.md` section 15). On the live site this
  waits for the Worker deploy.
- A link nobody knows waits 14 to 36 s for You need access, on live's code too: `findShareLink`
  reads the record of every deck in turn (167 on the preview) when the index has no row. Fixed in
  the next section.

**Not measured**: another region, a deck with pictures, and live editing over the Worker on a
preview that the Worker can call back.

## One call to open a shared deck, and dead links: 2026-12-25

Built on this Mac, then measured on a preview (below).

**The two calls are one.** `POST /s/open` answers the deck with the address, and the page asks for
the deck itself only when that part is missing. Joining them saved nothing alone, because the time was
in store reads that waited for each other. These now run side by side:

- A record's version and its body, on a private store. The body still has to match the version, or
  the older, slower reads decide (`provenGet`). A public store keeps the old order, because asking it
  for a missing file leaves a cached miss behind.
- The deck's own reads start when the link index names the deck. Nothing of them is sent unless the
  link opens.
- The trash check runs beside the access record, the seed check beside the link lookup, and the
  comments' head beside the deck's records.

**Who may read it is asked last.** The person, the access record and the trash stamp are read after the
person's grant is stored, past this instance's copies. `link-doors.test.ts` ends the link while it is
being opened: turned off here, turned off on another instance, replaced, restricted, trashed and
deleted. None of the six answers holds the deck.

**A dead link asks the index once.** The first unknown link after this goes live reads every deck's
record, 32 at a time, writes any missing index entry, and marks the index complete
(`index/links.json`). From then on a link the index does not know is refused without reading a
record. Two rules keep that true: a link is refused at creation when its index entry cannot be
written, and a pass that could not read every record does not mark the index. Backups leave the mark
out, so a restored store reads its records once more.

**Measured** in Chromium against `next start` and a stand-in for the file store that takes 80 ms per
call, with 168 decks and a new browser profile per visit. Both builds had the same settings and took
turns. Medians, with the lowest and highest:

| Visit                              | Before                 | After                     |
| ---------------------------------- | ---------------------- | ------------------------- |
| Editor ready, server just started  | 3,620 (3,350 to 4,336) | 2,242 ms (2,147 to 2,355) |
| Editor ready, repeat               | 1,173 (1,135 to 1,438) | 864 ms (843 to 1,051)     |
| Dead link, server just started     | 37,871 ms              | 1,769 and 1,902 ms        |
| Dead link, repeat                  | 33,097 ms              | 299 to 328 ms             |
| The first dead link the store sees | as above               | 9,896 ms, once            |

Ten visits in each editor cell, one before and up to three after for dead links. The first slide was
not changed.

**What this cannot show**: how long Vercel takes to start a function, the real store's delay, and so
the time after an idle pause on the live site. On the preview those two calls took 2.7 s and 2.5 to
2.7 s after ten idle minutes. The preview below measured it again.

**On a preview, 2026-12-26.** One private preview of `6a738738b`, beside the preview of `e9608739e`
from the day before, over the same store of 167 decks, with one blank deck's viewer link. In
milliseconds from the click, medians with the lowest and highest; the two builds took turns.

| Visit                              | Preview of the day before | This build              |
| ---------------------------------- | ------------------------- | ----------------------- |
| Editor ready, ten idle minutes, 3  | 5,312 (5,256 to 5,371)    | 3,237 (3,143 to 3,436)  |
| Editor ready, repeat, 8            | 1,410 (1,330 to 3,631)    | 1,222 (1,026 to 3,320)  |
| First slide, ten idle minutes, 3   | 532 (529 to 585)          | 621 (554 to 641)        |
| First slide, repeat, 8             | 365 (321 to 504)          | 349 (278 to 466)        |
| Dead link, ten idle minutes, 2     | 39,864 and 38,889         | 2,991 and 3,029         |
| Dead link, repeat                  | 41,974, one visit         | 650 to 795, four visits |
| The first dead link the store sees | as above                  | 29,679, once            |

The first slide's code is the same in both. Going live makes one dead link slow once more, so the
person who ships can open one made-up link to take that wait.

**Access on that preview.** A link turned off, a link replaced, the trash, a restriction and a
deletion each ended the early slide within 150 ms of the answer, sent no slide and no deck to a new
visit, and closed the open tab in 8 to 20 s, though the preview's Worker still cannot pass the login
wall. The tab fix of `readTier` therefore holds there. One request sent 145 ms after a link was
turned off was still answered.

**Found on the way.** After a restore, a link was refused for up to 3.4 s, on both previews: each
instance remembers for 5 s that a deck is in the trash, and the link's lookup believed it. For 0.2 s
after a trash the same memory still let a link in. The lookup now reads the trash stamp fresh, as it
reads the access record (`link-exchange.ts`). Fixed after the build and tested on this Mac only.

## The plan

Each step has its rule before it is tried. A step that misses its rule is dropped.

1. **Open without waking a server.** Static pages skip the proxy's function. A deck anyone may open
   is served from the edge as one published copy per revision, and the store read behind it is one
   object. Pass: the document of an open deck ends within 300 ms in five of five opens after ten
   idle minutes, on a preview. A deck made restricted, trashed or deleted stops being served at
   once, a restricted deck never enters the shared copy, and the security headers are unchanged in
   strength.
2. **Open from this device.** A deck opened before draws from the browser's own copy, then catches
   up. Pass: the first slide draws within 100 ms with the network throttled, and a deck the person
   can no longer read is removed and not drawn as current.
3. **One home for a deck.** The deck's Cloudflare object, which already orders every edit, becomes
   the source of truth and publishes the copies of step 1. Vercel Blob keeps backups. Pass: the
   editor's document within 500 ms after ten idle minutes, saves no slower than the baseline still
   to be read, backups and exports proven by a restore and an export, and the bill within
   `docs/NEXT.md`'s $20 a month. Moving real decks needs Kevin.
4. **Send less script.** Each route to its target above, after the redesign merges.
5. **The graphics chip.** HTML-in-Canvas for slide changes, Stack and the filmstrip (Chrome 157 and
   later; this Mac has 159), and WebGPU for the shaders. Pass: a lower longest frame at phone
   width with no loss of text sharpness or accessibility; today's drawing stays as the fallback.

The Rust dither needs no step: `apps/studio/src/workers/dither.worker.ts` already loads its wasm
build. `docs/performance.md` line 51 still says otherwise.

100x is possible where a sleeping server is the wait: 11.6 s to about 0.12 s. It is not possible for
an open that takes 0.3 s today, or for a click that already draws in the next frame.

## Decks shared by link: on the live site, 2026-12-26

`efc304f94`, in this order: migration `0007_link_doors.sql`, the Worker, the app. The first made-up
link took 28.0 s and marked the index; the next three took 244 to 394 ms. One blank scratch deck made
before the update, its viewer link, a new browser profile per visit, one Mac in the western United
States. Milliseconds from the click, medians with the lowest and highest:

| Visit                             | Before the update      | After                  |
| --------------------------------- | ---------------------- | ---------------------- |
| First slide, repeat               | 1,594 (1,335 to 7,084) | 376 (301 to 577)       |
| Editor ready, repeat              | 1,689 (1,422 to 7,235) | 1,183 (980 to 1,413)   |
| First slide, ten idle minutes, 3  | not measured           | 661 (598 to 772)       |
| Editor ready, ten idle minutes, 3 | not measured           | 3,406 (3,328 to 3,699) |
| Dead link, ten idle minutes, 2    | not measured           | 2,480 and 2,322        |
| Dead link, repeat, 4              | not measured           | 562 to 693             |

The repeats are 6 visits before and 8 after. Links made before the update opened with their roles,
two browsers edited live over the Worker, and a link was right at once after three trashes and
restores (0 wrong answers of 400). A link turned off, a link replaced, and the deck restricted,
trashed and deleted each ended the early slide, the open tab (6 to 18 s) and new visits.
