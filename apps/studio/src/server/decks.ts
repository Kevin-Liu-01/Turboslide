import type { DeckTemplateId } from '@turboslide/schema/actions';
import { DECK_TEMPLATES } from '@turboslide/schema/actions';
import type { Color } from '@turboslide/schema/color';
import { shaderPaletteOfDeck } from '@turboslide/materials/presets';
import { deckAppearance, isTrashed, slidePlay, slideTitle } from '@turboslide/schema/deck';
import type { Appearance, DeckDocument } from '@turboslide/schema/deck';
import { LINK_VIEW_FORMAT } from '@turboslide/realtime/doors';
import type { LinkView } from '@turboslide/realtime/doors';
import { SLUG_PATTERN } from '@turboslide/schema/ids';
import type { Author } from '@turboslide/schema/mutations';
import type { HostingFacts } from '@turboslide/store/hosted';
import type {
  CopyDeckInput,
  CopyDeckResult,
  CreateDeckResult,
  DeckHead,
  TrashState,
} from '@turboslide/store/templates';
import { StaleRevisionError } from '@turboslide/store/templates';
import { roomOfDeck } from '@turboslide/chrome/deck-room';
import { DEFAULT_ROOM, sameRoom } from '@turboslide/chrome/room';
import type { Room } from '@turboslide/chrome/room';
import { coverRoom, roomOfSlide } from '../page-parts/slide-room';
import { LEAD_CARDS } from '@turboslide/chrome/shell-data';
import { SPRITE, SPRITE_NAMES, spriteMarkup } from '@turboslide/theme/sprite';
import type { ViewerDeck, ViewerSlide } from '@turboslide/viewer/model';
import { isPictureKind, motionField } from '@turboslide/viewer/model';

import { htmlFrameFor } from '@turboslide/render/blocks/html-escape';
import { htmlLayerFrameFor } from '@turboslide/render/sanitize/frame';
import { slideCounter } from '@turboslide/render/deck';
import { escapeAttr, escapeText } from '@turboslide/render/html';
import {
  FRAME_HTML,
  GT_BAND,
  bandAssetResolver,
  counterText,
  frameBandHtml,
  frameBandOf,
} from '@turboslide/render/stage';

import type { DeckCardStanding } from '../page-parts/deck-card';
import { viewerAssetBase } from './asset-base';
import type { AuthContext, Via } from './authorize';
import type { ListingScope } from './deck-scope';
import { getRequest, setResponseHeader } from './next/request-scope';
import { createServerFn } from './next/server-fn';
import { SERVER_FN_PREFIX } from './next/server-fn-path';
import { renderSlide } from './render';
import type { LiveDocument } from './room';
import {
  createStoredDeck,
  deckCardFacts,
  ensureDecks,
  hostingFacts,
  hasStoredDeck,
  openDeckStore,
  storeSelection,
  viewStoredDeck,
} from './root';
import { copyHeaders, mayShare } from './shared-copy';

/**
 * The studio's read side of the document (SPEC 4.1, 5.3) and the server side of the home page,
 * the trash and the File menu's deck dialogs (gslides-parity SPEC 6.2 to 6.5): the deck through
 * its store (server/root.ts picks the backend: the checkout's decks/, the hosted overlay, or the
 * Blob mirror), validated by the store's read (SPEC 4.4), rendered once per slide through
 * renderSlide so the client sets innerHTML and never sees the block model. Every function below
 * goes through the hosted collection (`ensureDecks`, `openDeckStore`), so it behaves the same on
 * the file, tmp and Blob stores. The server functions are called at `/api/s/decks.<name>`, and the
 * browser reaches them through rpc/decks.ts (docs/REBUILD.md 4.3 item 1).
 *
 * A missing deck answers null, and the routes 404, on every store (the focus round, cycle 3;
 * VERIFICATION C2-F19 and C2-F20). Before this a checkout served `decks/fixture` for any id it
 * did not hold, with `fallback` set on the payload (the M1 viewer spec's stand in before the
 * first import; the spec has opened /deck/gt-brand since), so on the check's file store server
 * `/deck/<unknown id>` answered 200 with the fixture and `/deck/<id>` answered 200 after Delete
 * forever had removed the deck's folder, while the preview and the tmp store answered 404. The
 * `fallback` field of the viewer payload stays for the type; nothing sets it.
 */

/** The author the home page writes as (Rename); the editor's default author (editor/EditorRoot.tsx). */
const HOME_AUTHOR: Author = { kind: 'human', name: 'studio' };

/**
 * One card of the home page and the trash (gslides-parity SPEC 6.2): `deck.list`'s head plus the
 * facts the picture needs: the deck's appearance (SPEC 7.2.3), its first slides and its room.
 */
export type DeckCard = DeckHead & {
  appearance: Appearance;
  /** the first slide's id, for the 320 by 180 thumbnail; null for a deck without slides */
  firstSlide: string | null;
  /** the slides after it, up to four, for the pile on /decks/stack */
  nextSlides?: string[];
  /** the hue and the chroma the interface takes from this deck (docs/redesign/WASH.md 2) */
  room: Room;
  /** the deployment's example deck, listed for Import slides alone (deck-scope.ts exampleHead) */
  example?: true;
};

export type DeckPayload = {
  deck: ViewerDeck;
  /**
   * the appearance the slides were rendered in: the caller's `theme`, else the deck's own
   * (docs/archive/rounds/POLISH.md item 77: the print route draws and downloads the deck as it is)
   */
  theme: 'light' | 'dark';
  /** the theme's icon sprite (63 Heroicons plus gt-mark), inlined once per page */
  sprite: string;
  /** validation issues at severity 3, for the console and the sidebar later */
  issues: string[];
  /** the ids of the skipped slides (SPEC 7.2.1), listed so print can name what it left out */
  skipped: string[];
  /**
   * set when `slides: 'first'` left every slide after the lead (`LEAD_CARDS`) with an empty `html`
   * (gslides-parity SPEC-4 3.11; docs/rebuild/lane-6.md P1): the viewer routes fetch the rest
   * through `getDeckSlides` behind the document
   */
  partial?: true;
  /**
   * when the route asked (`card: true`, the /deck route): how a stranger holding only this address
   * reaches the deck, its general access (`open`) or the address's publish token (`publish`), so
   * the link unfurls with the first slide (GF-2.1, server/deck-card.ts); absent when a stranger
   * cannot open the deck, and the link keeps the site's card
   */
  card?: DeckCardStanding;
};

/** The rest of a partial payload (SPEC-4 3.11): rendered HTML by slide id for the slides the document left out. */
export type DeckSlidesPayload = {
  revision: number;
  html: Record<string, string>;
};

type Loaded = { servedId: string; document: DeckDocument; issues: string[] };

/** Reads a deck through its store; null when the store does not hold it. */
async function loadDeck(deckId: string): Promise<Loaded | null> {
  // a reader's first open on an instance reads the published object instead of mirroring the deck
  const viewed = await viewStoredDeck(deckId);
  if (viewed !== null) return { servedId: deckId, document: viewed, issues: [] };
  try {
    const read = await (await openDeckStore(deckId)).read();
    return {
      servedId: deckId,
      document: read.document,
      issues: read.issues
        .filter((issue) => issue.severity === 3)
        .map((issue) => `${issue.file}${issue.pointer}: ${issue.message}`),
    };
  } catch (error) {
    // a missing deck is a RangeError, a folder that is not a deck a TypeError; anything else
    // (the store unreachable) is the route's error
    if (error instanceof RangeError || error instanceof TypeError) return null;
    throw error;
  }
}

/** The sprite the stage carries: the same markup the renderer inlines (SPEC 5.1). */
function sprite(): string {
  return spriteMarkup();
}

type ViewerBuildOptions = {
  theme: 'light' | 'dark';
  /**
   * render the HTML of the lead slides alone (the first `LEAD_CARDS`, the cards of the sidebar's
   * first screen and the stage's first slide), or of every slide after the lead, or of all
   * (SPEC-4 3.11; docs/rebuild/lane-6.md P1), or of the stage's first slide alone
   */
  slides?: 'all' | 'first' | 'rest' | 'one';
  /** carry the speaker notes; off for the public view and embed payloads (SPEC 6.6, R10 C3 item 1) */
  notes: boolean;
  /** carry the skipped slides; off for the public payloads and present mode (SPEC 7.2.1) */
  includeSkipped: boolean;
  /** how an `html` block renders (gslides-parity SPEC-3 8.4): inside the sandboxed frame, or as its note */
  htmlPolicy: 'frame' | 'note';
  /** the theme's sheet.css text for the frame's variables; empty when the bundle has none */
  sheetCss: string;
};

let sheetCssCache: string | undefined;

/**
 * The theme's sheet.css text for the frame's variables, loaded once per process through
 * packages/render's theme-node (a node module, so the import is dynamic: the import stays out of
 * every module that imports this one for its types or its server functions).
 */
async function sheetCss(): Promise<string> {
  if (sheetCssCache === undefined) {
    try {
      const { loadThemeBundle } = await import('@turboslide/render/theme-node');
      sheetCssCache = loadThemeBundle().sheetCss;
    } catch {
      sheetCssCache = '';
    }
  }
  return sheetCssCache;
}

function buildViewerDeck(
  requestedId: string,
  servedId: string,
  loaded: Loaded,
  options: ViewerBuildOptions,
  assetBase: string,
): { deck: ViewerDeck; skipped: string[] } {
  const { deck, slides } = loaded.document;
  const cover = coverRoom(deck, slides);
  const out: ViewerSlide[] = [];
  const skipped: string[] = [];
  let n = 0;
  for (const section of deck.sections) {
    for (const slideId of section.slideIds) {
      const slide = slides[slideId];
      if (!slide) continue;
      if (slide.skip === true) {
        skipped.push(slideId);
        if (!options.includeSkipped) continue;
      }
      n += 1;
      // the document carries the lead slides' HTML alone when asked, so the stage and the
      // sidebar's first cards paint from the document (docs/rebuild/lane-6.md P1); the viewer
      // fetches the rest after it mounts (SPEC-4 3.11), and the request for the rest leaves the
      // lead out
      const wanted =
        options.slides === 'first'
          ? out.length < LEAD_CARDS
          : options.slides === 'one'
            ? out.length === 0
            : options.slides === 'rest'
              ? out.length >= LEAD_CARDS
              : true;
      const rendered = wanted
        ? renderSlide(deck, slide, {
            theme: options.theme,
            chrome: true,
            assetBase,
            blockAttrs: true,
            gtWord: true,
            // the sidebar's clones offer a picture's 400 px copy (HR-PC#6, viewer small-copies.ts)
            thumbs: true,
            // every `html` block lands in the sandboxed frame (SPEC-3 8.4 item 2), or as its note
            htmlFrame: htmlFrameFor({
              theme: options.theme,
              assetUrl: (path: string) => assetBase + path,
              sheetCss: options.sheetCss,
              policy: options.htmlPolicy,
              publicStoreHost: process.env.TURBOSLIDE_PUBLIC_STORE_HOST ?? null,
            }),
            // the deck's and the slide's HtmlLayer (docs/html-layers.md 4, 5): the markup in the
            // same sandboxed frame; under the policy that shows an html block's note, neither the
            // layer's CSS nor its markup is drawn
            ...(options.htmlPolicy === 'note'
              ? { htmlLayersOff: true }
              : {
                  htmlLayerFrame: htmlLayerFrameFor({
                    theme: options.theme,
                    assetUrl: (path: string) => assetBase + path,
                    sheetCss: options.sheetCss,
                    publicStoreHost: process.env.TURBOSLIDE_PUBLIC_STORE_HOST ?? null,
                  }),
                }),
          })
        : { html: '' };
      const asset = 'picture' in slide ? deck.assets[slide.picture.asset] : undefined;
      const picture =
        isPictureKind(slide.kind) && asset
          ? 'neutral' in asset.twins
            ? { light: assetBase + asset.twins.neutral, dark: assetBase + asset.twins.neutral }
            : { light: assetBase + asset.twins.light, dark: assetBase + asset.twins.dark }
          : undefined;
      const room = roomOfSlide(deck, slide);
      out.push({
        id: slideId,
        n,
        title: slideTitle(slide, n),
        ...(sameRoom(room, cover) ? {} : { room }),
        kind: slide.kind,
        sectionId: section.id,
        html: rendered.html,
        picture,
        /* the show's, the view route's and the print route's frames follow Insert > Slide numbers
           through the same rule the editor stage and the exports read (return/build/b5.md request 12) */
        counter: slideCounter(deck, slide, 1, 1) !== '',
        /* the slide's Playback for the viewer's and the show's ShaderLayer (the shader design 3.1) */
        ...(slidePlay(deck, slide) === 'hold' ? { play: 'hold' as const } : {}),
        ...(options.notes && slide.notes !== undefined ? { notes: slide.notes } : {}),
        /* the slide clock's input for the show (HTML-SLIDES-DESIGN 2.6); a slide without motion adds nothing */
        ...motionField(deck.defaults, slide),
      });
    }
  }
  const kept = new Set(out.map((slide) => slide.id));
  return {
    deck: {
      id: requestedId,
      title: deck.title,
      revision: deck.revision,
      sections: deck.sections
        .map((section) => ({
          id: section.id,
          name: section.name,
          slideIds: section.slideIds.filter((id) => kept.has(id)),
        }))
        // a section whose every slide is skipped leaves the payload with them
        .filter((section) => section.slideIds.length > 0),
      slides: out,
      fallback: servedId === requestedId ? undefined : servedId,
      /* the brand kit's frame band for the viewer's and the print page's Frame (docs/archive/rounds/PRODUCT.md 4.1) */
      band: frameBandOf(
        deck,
        options.theme,
        bandAssetResolver(deck, (_id, _theme, path) => assetBase + path),
      ),
      /* the deck's shader palette, so a shader the viewer plays draws the colours of its still */
      palette: shaderPaletteOfDeck(deck),
      room: cover,
    },
    skipped,
  };
}

// ---------------------------------------------------------------------------------------------
// The home page and the trash (gslides-parity SPEC 6.2, 6.4)

/**
 * One card from a head: the thumbnail facts and the room come from the deck's manifest without
 * validating the whole deck (server/root.ts deckCardFacts; a home page of a dozen decks would otherwise
 * validate a thousand slides on every load). `HostedDecks.list` has synced the folder before.
 */
function cardOf(head: DeckHead): DeckCard {
  const { appearance, firstSlide, nextSlides, theme, background } = deckCardFacts(head.id);
  return {
    ...head,
    appearance,
    firstSlide,
    ...(nextSlides === undefined ? {} : { nextSlides }),
    room: roomOfDeck({
      id: head.id,
      theme,
      appearance,
      background: background as Color | undefined,
    }),
  };
}

/**
 * The listing scope of the request being served (docs/NEXT.md 3.2 H2; server/deck-scope.ts): the
 * whole store for a checkout's file store and the deployment's admin bearer, the caller's own and
 * shared decks for a signed in person, and nothing from the store for an anonymous visitor, whose
 * page draws this browser's Recent record (page-parts/recent.ts).
 */
async function pageScope(): Promise<ListingScope> {
  const fileStore = storeSelection().kind === 'file';
  if (fileStore) return { kind: 'every' };
  const [{ listingScope }, { requestIdentity, sessionCacheKey }] = await Promise.all([
    import('./deck-scope'),
    import('./auth/identity'),
  ]);
  try {
    const request = getRequest();
    /* no account session and no bearer: an anonymous visitor, whose page reads this browser's
       Recent record; nothing is resolved or read for it */
    if (sessionCacheKey(request) === null && !request.headers.has('authorization'))
      return { kind: 'browser' };
    const identity = await requestIdentity(request);
    return listingScope({ kind: identity.kind, ctx: identity.ctx }, { fileStore, page: true });
  } catch {
    return { kind: 'none' };
  }
}

/**
 * The viewer's decks outside the trash, for the home page's Recent presentations, the Open dialog
 * and the Import slides dialog (gslides-parity SPEC 6.2), newest first by the updatedAt the store
 * rewrites on every write, scoped to the viewer (docs/NEXT.md 3.2 H2): a signed in person's own
 * and shared decks, an anonymous visitor's none (the page draws this browser's Recent record), a
 * checkout's every deck. The heads come through the collection (`HostedDecks.list`), which on
 * Blob syncs every deck so a title or a trash stamp written on another instance shows here at
 * once; an anonymous visitor's listing reads no store listing. The deployment's example deck
 * follows the viewer's own, marked `example` (the Round 1 follow-up, lane A item 1): Import slides
 * offers it to every browser and File > Open leaves it out.
 */
export const listDecks = createServerFn({ name: 'decks.listDecks', method: 'GET' }).handler(
  async (): Promise<DeckCard[]> => {
    const { exampleHead, listScoped, studioScopeDeps } = await import('./deck-scope');
    const scope = await pageScope();
    const listed = await listScoped(scope);
    /* the example deck after the viewer's own, marked for Import slides (deck-scope.ts exampleHead) */
    const decks = await ensureDecks();
    const example = await exampleHead(new Set(listed.map((head) => head.id)), scope, {
      readRecord: (await studioScopeDeps()).readRecord,
      readHead: (deckId) => decks.head(deckId),
    });
    return [...listed, ...(example === null ? [] : [example])].map(cardOf);
  },
);

/** What `/decks` lists and whether the viewer may ask for every deck (docs/NEXT.md 3.2 H2). */
export type HomeListing = { cards: DeckCard[]; admin: boolean };

/**
 * `/decks`' listing (docs/NEXT.md 3.2 H2, question 8): the viewer's own and shared decks, and for
 * the deployment's admin every deck the store holds behind the page's filter (`show: 'all'`). A
 * caller who is not the admin is answered their own listing whatever `show` says.
 */
export const listHomeDecks = createServerFn({ name: 'decks.listHomeDecks', method: 'GET' })
  .validator((input: { show?: 'all' }): { show?: 'all' } =>
    input.show === 'all' ? { show: 'all' } : {},
  )
  .handler(async ({ data }): Promise<HomeListing> => {
    const { listScoped } = await import('./deck-scope');
    const scope = await pageScope();
    const admin = scope.kind === 'own' && scope.admin;
    const listed = await listScoped(admin && data.show === 'all' ? { kind: 'every' } : scope);
    return { cards: listed.map(cardOf), admin };
  });

/** What /decks/trash draws: the cards, and the ids this browser's trash record can forget. */
export type TrashListing = { cards: DeckCard[]; gone: string[] };

/**
 * The decks in the trash, newest stamp first, for /decks/trash (gslides-parity SPEC 6.4), in the
 * scope /decks takes (`pageScope`): every one for a checkout and the admin bearer, the ones a
 * signed in person or a key's owner owns (deck-scope.ts `ownedTrash`, one listing), and for an
 * anonymous visitor the trashed decks it owns among this browser's ids (`deckIds`: its trash record
 * and its Recent record, page-parts/recent.ts), read one id at a time and never by a listing
 * (deck-scope.ts `browserTrash`). The Round 1 fix round (VERIFICATION.md "Round 1, pass 1" finding
 * 4): the page took the action's scope, so a cookieless stranger's minted principal read as `own`
 * and every visit listed the whole store (13.5 to 14.7 s cold on the preview's 172 decks).
 */
export const listTrashedDecks = createServerFn({ name: 'decks.listTrashedDecks', method: 'GET' })
  .validator((input: { deckIds?: readonly string[] } | undefined): { deckIds: string[] } => ({
    deckIds: Array.isArray(input?.deckIds)
      ? input.deckIds.filter((id): id is string => typeof id === 'string' && SLUG_PATTERN.test(id))
      : [],
  }))
  .handler(async ({ data }): Promise<TrashListing> => {
    const scope = await pageScope();
    if (scope.kind === 'none') return { cards: [], gone: [] };
    const newest = (heads: DeckHead[]): DeckCard[] =>
      heads.sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? '')).map(cardOf);
    const [{ BROWSER_TRASH_MAX, browserTrash, ownedTrash, studioScopeDeps }, { timed }] =
      await Promise.all([import('./deck-scope'), import('./server-timing')]);
    if (scope.kind === 'browser') {
      const ids = data.deckIds.slice(0, BROWSER_TRASH_MAX);
      if (ids.length === 0) return { cards: [], gone: [] };
      const [{ requestContext }, { readRecord }, decks] = await Promise.all([
        import('./authorize'),
        studioScopeDeps(),
        ensureDecks(),
      ]);
      const ctx = await requestContext();
      /* one record read per id and one head per owned id, named in server-timing (H9) */
      const found = await timed('trash-ids', () =>
        browserTrash(ids, ctx, { readRecord, readHead: (deckId) => decks.head(deckId) }),
      );
      return { cards: newest(found.heads), gone: found.gone };
    }
    const kept = await timed('trash-listing', async () => {
      const heads = await (await ensureDecks()).list({ includeTrashed: true });
      return ownedTrash(
        heads,
        scope,
        scope.kind === 'every' ? { readRecord: async () => null } : await studioScopeDeps(),
      );
    });
    return { cards: newest(kept), gone: [] };
  });

/** The store facts the deck list and the editor show (the hosting round). */
export const getHostingFacts = createServerFn({
  name: 'decks.getHostingFacts',
  method: 'GET',
}).handler(async (): Promise<HostingFacts> => hostingFacts());

/**
 * `from` is a built in id or any id of the template index (docs/archive/rounds/PRODUCT.md 4.3);
 * createDeck refuses an unknown one naming the index. `id` is accepted from an older page and
 * ignored: a new deck's id is random (H3, DATA-V1).
 */
export type CreateDeckInput = { name: string; from: DeckTemplateId | string; id?: string };

function isTemplateId(value: unknown): value is string {
  return typeof value === 'string' && SLUG_PATTERN.test(value);
}

function requireSlug(value: unknown, name: string): string {
  if (typeof value !== 'string' || !SLUG_PATTERN.test(value))
    throw new TypeError(`${name} must be a slug`);
  return value;
}

function optionalRevision(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0)
    throw new TypeError(`${name} must be a non-negative integer revision`);
  return value;
}

/** A stale baseRevision against the collection reads as one sentence the page can show. */
async function mapStale<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof StaleRevisionError)
      throw new Error(`${error.message}. Reload the page and try again`);
    throw error;
  }
}

/**
 * deck.create for the studio (the home page's GT brand deck card, the editor's window API): one
 * call into @turboslide/store/templates createDeck through the collection, the same function the
 * CLI and the MCP server run, over the decks folder the backend owns; the Blob backend uploads
 * the new deck before it answers.
 */
export const createDeckFn = createServerFn({ name: 'decks.createDeck', method: 'POST' })
  .validator((input: CreateDeckInput): CreateDeckInput => {
    if (typeof input.name !== 'string' || input.name.trim() === '')
      throw new TypeError('name must be a non-empty string');
    if (!isTemplateId(input.from))
      throw new TypeError(
        `from must be a template id of the index (${DECK_TEMPLATES.join(', ')} or a saved template)`,
      );
    if (input.id !== undefined && (typeof input.id !== 'string' || !SLUG_PATTERN.test(input.id)))
      throw new TypeError('id must be a slug');
    return {
      name: input.name,
      from: input.from,
      ...(input.id !== undefined ? { id: input.id } : {}),
    };
  })
  .handler(async ({ data }): Promise<CreateDeckResult> => {
    // no deck yet, so no authorize(): the read only switch and the deck creates per day quota
    // (SPEC-3 8.3, 8.12); the owner of the new record is B2's `create(input, owner)` (day five)
    const { identityLabel, requestContext } = await import('./authorize');
    const { assertFlag } = await import('./flags');
    const { assertQuota, tierOf } = await import('./ratelimit');
    const ctx = await requestContext();
    const identity = identityLabel(ctx) ?? 'anonymous';
    await assertFlag('readOnly', { identity, action: 'deck.create' });
    await assertQuota('deckCreatesPerDay', {
      identity,
      tier: tierOf(ctx),
      action: 'deck.create',
      transport: 'window',
    });
    // the record of SPEC-3 6.1 first, then the deck (H3, DATA-V3): restricted, the creator its
    // owner; a caller with no identity is refused, and no deck is ever made without its record.
    // The id is 128 random bits whatever the page sent (H3, DATA-V1): a slug of the title was
    // guessable, and a taken one answered "exists already" for a deck the caller may not read
    const { createWithFreshId } = await import('./access');
    const { made } = await createWithFreshId(ctx, (deckId) =>
      createStoredDeck({ name: data.name, from: data.from, id: deckId }),
    );
    // no path of this instance in the answer, `dir` the store's `decks/<id>` (H3, DATA-V6)
    const { publicDeckAnswer } = await import('./paths-out');
    return publicDeckAnswer(made);
  });

export type RenameDeckInput = { deckId: string; name: string; baseRevision?: number };
export type RenameDeckResult =
  { ok: true; title: string; revision: number } | { ok: false; message: string };

/**
 * Rename from the home page's card menu (gslides-parity SPEC 6.3): one `deck.set /title` through
 * the deck's store, the write `deck.rename` makes in the editor and the CLI, so the version log
 * carries it like any other write. A stale baseRevision comes back as the store's conflict text.
 */
export const renameDeckFn = createServerFn({ name: 'decks.renameDeck', method: 'POST' })
  .validator((input: RenameDeckInput): RenameDeckInput => {
    const deckId = requireSlug(input.deckId, 'deckId');
    if (typeof input.name !== 'string' || input.name.trim() === '')
      throw new TypeError('name must be a non-empty string');
    const baseRevision = optionalRevision(input.baseRevision, 'baseRevision');
    return {
      deckId,
      name: input.name.trim(),
      ...(baseRevision !== undefined ? { baseRevision } : {}),
    };
  })
  .handler(async ({ data }): Promise<RenameDeckResult> => {
    // authorize(rename) first (SPEC-3 6.2); the author is the session's, never the page's
    const { authorizeRequest } = await import('./authorize');
    const { assertFlag } = await import('./flags');
    const { author } = await authorizeRequest(data.deckId, 'rename', {
      action: 'deck.rename',
      fallbackAuthor: HOME_AUTHOR,
    });
    await assertFlag('readOnly', { deckId: data.deckId, action: 'deck.rename' });
    const store = await openDeckStore(data.deckId);
    const baseRevision = data.baseRevision ?? (await store.revision());
    const outcome = await store.write({
      baseRevision,
      author,
      note: 'deck.rename',
      mutations: [{ op: 'deck.set', path: '/title', value: data.name }],
    });
    if (outcome.ok) return { ok: true, title: data.name, revision: outcome.revision };
    return { ok: false, message: outcome.message };
  });

export type CopyDeckRequest = {
  deckId: string;
  name: string;
  slideIds?: string[];
  removeNotes?: boolean;
  /** carry the comment threads (docs/archive/rounds/POLISH.md item 98) */
  copyComments?: boolean;
  baseRevision?: number;
};

/**
 * Make a copy (gslides-parity SPEC 6.5, `deck.copy`): the collection copies the deck under the
 * slug of the new name, every slide or the named ones, with or without the speaker notes, and on
 * the Blob backend pushes the copy before it answers. The dialog opens the copy in a new tab.
 */
export const copyDeckFn = createServerFn({ name: 'decks.copyDeck', method: 'POST' })
  .validator((input: CopyDeckRequest): CopyDeckRequest => {
    const deckId = requireSlug(input.deckId, 'deckId');
    if (typeof input.name !== 'string' || input.name.trim() === '')
      throw new TypeError('name must be a non-empty string');
    if (
      input.slideIds !== undefined &&
      (!Array.isArray(input.slideIds) ||
        input.slideIds.length === 0 ||
        !input.slideIds.every((id) => typeof id === 'string' && SLUG_PATTERN.test(id)))
    )
      throw new TypeError('slideIds must be a non-empty list of slugs');
    const baseRevision = optionalRevision(input.baseRevision, 'baseRevision');
    return {
      deckId,
      name: input.name.trim(),
      ...(input.slideIds !== undefined ? { slideIds: input.slideIds } : {}),
      ...(input.removeNotes === true ? { removeNotes: true } : {}),
      ...(input.copyComments === true ? { copyComments: true } : {}),
      ...(baseRevision !== undefined ? { baseRevision } : {}),
    };
  })
  .handler(async ({ data }): Promise<CopyDeckResult> => {
    const { authorizeRequest, identityLabel } = await import('./authorize');
    const { assertFlag } = await import('./flags');
    const { assertQuota, tierOf } = await import('./ratelimit');
    const { ctx } = await authorizeRequest(data.deckId, 'copy', { action: 'deck.copy' });
    const { assertMayCopyComments, copyShapeFor, createWithFreshId } = await import('./access');
    // Copy comments is a share holder's (hardening HR-SD#1d; access.ts assertMayCopyComments)
    if (data.copyComments === true) await assertMayCopyComments(data.deckId, ctx);
    // the notes and the skipped slides the copier may not take stay out (access.ts copyShapeFor)
    const shape = await copyShapeFor(data.deckId, ctx);
    await assertFlag('readOnly', { deckId: data.deckId, action: 'deck.copy' });
    await assertQuota('deckCreatesPerDay', {
      identity: identityLabel(ctx) ?? 'anonymous',
      tier: tierOf(ctx),
      action: 'deck.copy',
      transport: 'window',
    });
    const input: CopyDeckInput = {
      id: data.deckId,
      name: data.name,
      ...(data.slideIds !== undefined ? { slideIds: data.slideIds } : {}),
      ...(data.removeNotes === true ? { removeNotes: true } : {}),
      ...shape,
      ...(data.copyComments === true ? { copyComments: true } : {}),
    };
    // the copy is a new deck: its record first, restricted, the copier its owner (SPEC-3 6.1;
    // VERIFICATION-3 finding 4; H3, DATA-V3), under a fresh random id (H3, DATA-V1)
    const { made } = await createWithFreshId(ctx, (newId) =>
      mapStale(async () => (await ensureDecks()).copy({ ...input, newId }, data.baseRevision)),
    );
    // no path of this instance in the answer, `dir` the store's `decks/<id>` (H3, DATA-V6)
    const { publicDeckAnswer } = await import('./paths-out');
    return publicDeckAnswer(made);
  });

export type DeckIdRequest = { deckId: string; baseRevision?: number };

function validateDeckId(input: DeckIdRequest): DeckIdRequest {
  const deckId = requireSlug(input.deckId, 'deckId');
  const baseRevision = optionalRevision(input.baseRevision, 'baseRevision');
  return { deckId, ...(baseRevision !== undefined ? { baseRevision } : {}) };
}

/** Move to trash (gslides-parity SPEC 6.4, `deck.trash`): the stamp on the manifest, the files stay. */
export const trashDeckFn = createServerFn({ name: 'decks.trashDeck', method: 'POST' })
  .validator(validateDeckId)
  .handler(async ({ data }): Promise<TrashState> => {
    const { authorizeRequest } = await import('./authorize');
    const { assertFlag } = await import('./flags');
    await authorizeRequest(data.deckId, 'trash', { action: 'deck.trash' });
    await assertFlag('readOnly', { deckId: data.deckId, action: 'deck.trash' });
    return mapStale(async () => (await ensureDecks()).trash(data.deckId, data.baseRevision));
  });

/** Restore from the trash (`deck.restore`): the snackbar's Undo and the trash page's Restore. */
export const restoreDeckFn = createServerFn({ name: 'decks.restoreDeck', method: 'POST' })
  .validator(validateDeckId)
  .handler(async ({ data }): Promise<TrashState> => {
    const { authorizeRequest } = await import('./authorize');
    const { assertFlag } = await import('./flags');
    await authorizeRequest(data.deckId, 'restore', { action: 'deck.restore' });
    await assertFlag('readOnly', { deckId: data.deckId, action: 'deck.restore' });
    return mapStale(async () => (await ensureDecks()).restore(data.deckId, data.baseRevision));
  });

/**
 * Delete forever (`deck.remove`): the folder on the file and tmp stores, the prefix and everything
 * under it on Blob. Irreversible; the trash page asks first, and nothing runs it on a schedule
 * (SPEC 0.24).
 */
export const removeDeckFn = createServerFn({ name: 'decks.removeDeck', method: 'POST' })
  .validator(validateDeckId)
  .handler(async ({ data }): Promise<{ id: string; removed: true }> => {
    // owner only (SPEC-3 8.2 "removeStoredDeck by anyone" closed): the `remove` cell is the owner's
    const { authorizeRequest } = await import('./authorize');
    const { assertFlag } = await import('./flags');
    await authorizeRequest(data.deckId, 'remove', { action: 'deck.remove' });
    await assertFlag('readOnly', { deckId: data.deckId, action: 'deck.remove' });
    // the deck's room on this instance goes first (room.ts closeRoom says why): a checkpoint run
    // pending or in flight would write the folder back after the removal (the focus round,
    // cycle 2; VERIFICATION C2-F19, `/deck/<id>` 200 after Delete forever on the check's server)
    const { closeRoom, purgeRoom } = await import('./room');
    await closeRoom(data.deckId);
    const removed = await mapStale(async () =>
      (await ensureDecks()).remove(data.deckId, data.baseRevision),
    );
    // the deck's Durable Object deletes its entries and rows once the store let the deck go
    // (RELIABILITY-20, hardening HR-RT#13); a removal the store refused keeps them
    await purgeRoom(data.deckId);
    return removed;
  });

export type DeckDetails = {
  id: string;
  title: string;
  slides: number;
  sections: number;
  revision: number;
  createdAt: string;
  updatedAt: string;
  trashedAt?: string;
};

/**
 * The Details dialog's facts (gslides-parity SPEC 12 "Details": Title, Slides, Sections, Created,
 * Last edit) from the deck's manifest; `deck.info` carries no stamps, so the dialog reads these.
 */
export const deckDetailsFn = createServerFn({ name: 'decks.deckDetails', method: 'GET' })
  .validator((input: { deckId: string }) => ({ deckId: requireSlug(input.deckId, 'deckId') }))
  .handler(async ({ data }): Promise<DeckDetails | null> => {
    // a caller who may not read the deck learns nothing: one null for a missing and a restricted deck
    const { authorize, requestContext } = await import('./authorize');
    const ctx = await requestContext();
    const read = await authorize(ctx, data.deckId, 'read', {
      action: 'deck.details',
      transport: 'window',
    });
    if (!read.ok) return null;
    const decks = await ensureDecks();
    const head = (await decks.list({ includeTrashed: true })).find((row) => row.id === data.deckId);
    if (head === undefined) return null;
    return {
      id: head.id,
      title: head.title,
      slides: head.slides,
      sections: head.sections,
      revision: head.revision,
      createdAt: head.createdAt,
      updatedAt: head.updatedAt,
      ...(head.trashedAt !== undefined ? { trashedAt: head.trashedAt } : {}),
    };
  });

export async function deckDetails(input: { deckId: string }): Promise<DeckDetails | null> {
  return deckDetailsFn({ data: input });
}

/**
 * One deck's card from its own head (the polish round, docs/archive/rounds/POLISH.md item 75): the home page
 * keeps a deck this browser opened on its grid until the store's listing holds it, and asks here
 * for the ones the listing does not hold yet. The answer is the card the listing would carry
 * (the title, the slide count, the appearance, the first slide), null for a deck that is
 * missing, in the trash or not readable by the caller, which is when the page forgets it. One
 * deck's read, not the whole listing, so a fresh deck costs one head sync.
 */
export const readDeckCardFn = createServerFn({ name: 'decks.readDeckCard', method: 'GET' })
  .validator((input: { deckId: string }) => ({ deckId: requireSlug(input.deckId, 'deckId') }))
  .handler(async ({ data }): Promise<DeckCard | null> => {
    const { authorize, requestContext } = await import('./authorize');
    const ctx = await requestContext();
    const read = await authorize(ctx, data.deckId, 'read', {
      action: 'deck.details',
      transport: 'window',
    });
    if (!read.ok) return null;
    let document: DeckDocument;
    try {
      document = (await (await openDeckStore(data.deckId)).read()).document;
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError) return null;
      throw error;
    }
    const deck = document.deck;
    if (isTrashed(deck)) return null;
    const slideIds = deck.sections.flatMap((section) => section.slideIds);
    return {
      id: deck.id,
      title: deck.title,
      slides: slideIds.length,
      sections: deck.sections.length,
      revision: deck.revision,
      createdAt: deck.createdAt,
      updatedAt: deck.updatedAt,
      appearance: deckAppearance(deck),
      firstSlide: slideIds[0] ?? null,
      nextSlides: slideIds.slice(1, 5),
      room: roomOfDeck({
        id: deck.id,
        theme: deck.theme,
        appearance: deckAppearance(deck),
        background: deck.defaults?.background?.color,
      }),
    };
  });

export type SourceDeckSlides = {
  id: string;
  title: string;
  revision: number;
  slides: { id: string; title: string; n: number; skip?: true }[];
};

/**
 * Another deck's slides in order with titles, for the Import slides dialog's second step
 * (gslides-parity SPEC 6.5) and File > Make a copy > Selected slides; read through the store so
 * the Blob backend syncs the source first. Null for a deck the store does not hold.
 */
export const sourceDeckSlidesFn = createServerFn({ name: 'decks.sourceDeckSlides', method: 'GET' })
  .validator((input: { deckId: string }) => ({ deckId: requireSlug(input.deckId, 'deckId') }))
  .handler(async ({ data }): Promise<SourceDeckSlides | null> => {
    const { authorize, requestContext } = await import('./authorize');
    const ctx = await requestContext();
    const read = await authorize(ctx, data.deckId, 'read', {
      action: 'deck.slides',
      transport: 'window',
    });
    if (!read.ok) return null;
    let document: DeckDocument;
    try {
      document = (await (await openDeckStore(data.deckId)).read()).document;
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError) return null;
      throw error;
    }
    let n = 0;
    const slides: SourceDeckSlides['slides'] = [];
    for (const section of document.deck.sections) {
      for (const id of section.slideIds) {
        const slide = document.slides[id];
        if (slide === undefined) continue;
        n += 1;
        slides.push({
          id,
          title: slideTitle(slide, n),
          n,
          ...(slide.skip === true ? { skip: true } : {}),
        });
      }
    }
    return {
      id: document.deck.id,
      title: document.deck.title,
      revision: document.deck.revision,
      slides,
    };
  });

// ---------------------------------------------------------------------------------------------
// The rendered payload of /deck, /embed, /present and /print

export type GetDeckInput = {
  deckId: string;
  theme?: 'light' | 'dark';
  /**
   * carry the speaker notes: only /present (the presenter's own window) and /print's "1 slide
   * with notes" ask; the public view and embed payloads never carry them (SPEC 6.6)
   */
  notes?: boolean;
  /** carry the skipped slides, marked in `skipped`: /print asks so its toggle needs no refetch (SPEC 7.2.1) */
  includeSkipped?: boolean;
  /** serve a deck in the trash: /print and /present may; /deck and /embed answer 404 (SPEC 6.4) */
  includeTrashed?: boolean;
  /** `?p=` of the published player (gslides-parity SPEC-3 6.4): read in present mode and the embed only */
  publishToken?: string;
  /**
   * the HTML the payload carries (gslides-parity SPEC-4 3.11): every slide's (the default, print
   * and the presenter), or the lead slides' alone (`LEAD_CARDS`), the rest fetched by
   * `getDeckSlides`
   */
  slides?: 'all' | 'first';
  /**
   * the revision the caller learned from `deckRevision` (SPEC-4 3.11; PP 5 "The Blob read path"):
   * it names the document in the request's URL, so an answer the CDN keeps is never served for a
   * newer revision; an answer whose document moved past it is not kept
   */
  revision?: number;
  /**
   * answer `card` (GF-2.1): the /deck route's link card asks whether a stranger holding only this
   * address may read the deck; the answer is the same for every reader of the URL
   */
  card?: boolean;
};

/**
 * Whether this handler answers a client's `/api/s/` request (a CDN entry) or a page's own read
 * (docs/REBUILD.md 4.3 item 1; server/next/server-fn-path.ts).
 */
function answersRpc(): boolean {
  try {
    return new URL(getRequest().url).pathname.startsWith(SERVER_FN_PREFIX);
  } catch {
    return false;
  }
}

/**
 * The cache headers of a deck read (SPEC-4 3.11; docs/SPEED.md step 1). The CDN keeps the answer
 * under the deck's tag (server/shared-copy.ts) when the request names the revision the document
 * is at, the reader reached the deck as anyone would (the general access of the deck, `via:
 * 'open'`, or the published player's token, which is in the URL), the payload is the one every
 * such reader gets (no notes, no skipped slides) and the record still says so now that the
 * answer is made. Everything else is `private, no-store`. Set on the server function's own
 * answer alone, never on the document the loader renders in process.
 */
async function setDeckCacheHeaders(
  input: GetDeckInput,
  shape: { notes: boolean; includeSkipped: boolean; via: string | null },
  revision: number,
): Promise<void> {
  if (!answersRpc()) return;
  const everyone = !shape.notes && !shape.includeSkipped;
  const shared =
    input.revision === revision &&
    everyone &&
    (shape.via === 'open' || shape.via === 'publish') &&
    (await mayShare(input.deckId, input.publishToken));
  const headers = shared ? copyHeaders(input.deckId) : { 'cache-control': 'private, no-store' };
  for (const [name, value] of Object.entries(headers)) setResponseHeader(name, value);
}

/** The payload shaped by role (SPEC-3 6.3): what the caller may read of notes and skipped slides. */
async function shapeByRole(
  ctx: AuthContext,
  deckId: string,
  input: GetDeckInput,
): Promise<{
  notes: boolean;
  includeSkipped: boolean;
  role: string;
  via: string | null;
  htmlPolicy: 'frame' | 'note';
}> {
  const { DeniedError, authorize, denialBody } = await import('./authorize');
  const { flagOn } = await import('./flags');
  const options = { transport: 'window' as const };
  const read = await authorize(ctx, deckId, 'read', { ...options, action: 'deck.view' });
  if (!read.ok) {
    // 410 travels to the page ("This presentation is no longer published"); 401 and 404 are one null
    if (read.status === 410) throw new DeniedError(410, denialBody(read, 'read'));
    return { notes: false, includeSkipped: false, role: 'none', via: null, htmlPolicy: 'note' };
  }
  const notes =
    input.notes === true &&
    (await authorize(ctx, deckId, 'readNotes', { ...options, action: 'deck.view' })).ok;
  const includeSkipped =
    input.includeSkipped === true &&
    (await authorize(ctx, deckId, 'readSkipped', { ...options, action: 'deck.view' })).ok;
  // the html block policy of SPEC-3 8.4: the owner and an unshared deck see the frame; a link or
  // publish visitor sees the note unless the owner's switch is on (the record's settings, through
  // B2's access store, are read by the shadow role's via until the store binds: `open`, `link`
  // and `publish` count as shared beyond the owner)
  const shared = read.via === 'link' || read.via === 'publish';
  const htmlPolicy: 'frame' | 'note' =
    (await flagOn('htmlBlocks')) === false ? 'note' : shared ? 'note' : 'frame';
  return { notes, includeSkipped, role: read.role, via: read.via ?? null, htmlPolicy };
}

/**
 * The deck's first slide as the editor's stage draws it, for the visitors of its share links
 * (server/link-doors.ts), with the shape a link's visitor gets from `getDeck`: no notes, no skipped
 * slide, an html block as its note. The box is the one the first render of the viewer's Sheet
 * draws, which Sheet.css fits without a script. Null for a deck with no slide to show.
 */
export async function drawLinkView(
  deckId: string,
  document: DeckDocument,
): Promise<LinkView | null> {
  const theme = deckAppearance(document.deck);
  const { deck } = buildViewerDeck(
    deckId,
    deckId,
    { servedId: deckId, document, issues: [] },
    {
      theme,
      slides: 'one',
      notes: false,
      includeSkipped: false,
      htmlPolicy: 'note',
      sheetCss: '',
    },
    await viewerAssetBase(deckId),
  );
  const slide = deck.slides[0];
  if (slide === undefined) return null;
  const { band } = deck;
  const backdrop = slide.picture?.[theme];
  const counter =
    slide.counter === true
      ? `<div class="counter">${escapeText(counterText(1, deck.slides.length, band?.counterFormat))}</div>`
      : '';
  // the picture fills its slide; a Present link's page moves it behind the slide (link-boot.ts)
  const sheet =
    `<div class="pt-sheet-stage" data-fit="css"><div class="sheet">` +
    `<div class="backdrop" aria-hidden="true">${backdrop === undefined ? '' : `<img src="${escapeAttr(backdrop)}" alt="">`}</div>` +
    `<div class="ts-stage stage">${FRAME_HTML}` +
    `${frameBandHtml(band ?? GT_BAND)}${counter}<div class="pt-slide">${slide.html}</div></div></div></div>`;
  // the page has no icons of its own until the editor brings the sprite
  const icons = SPRITE_NAMES.filter((name) => sheet.includes(`href="#${SPRITE[name].id}"`));
  return {
    format: LINK_VIEW_FORMAT,
    title: deck.title,
    room: slide.room ?? deck.room ?? DEFAULT_ROOM,
    html:
      `<div class="ts-stagewrap ts-sheet${backdrop === undefined ? '' : ' is-picture'}" data-theme="${theme}">` +
      `${spriteMarkup(icons)}${sheet}</div>`,
  };
}

type ShapedLoad = {
  loaded: Loaded;
  shape: Awaited<ReturnType<typeof shapeByRole>>;
  theme: 'light' | 'dark';
  holdsHtml: boolean;
};

/**
 * Whether the room's live document, rather than the store's, answers a viewer read when this
 * instance holds the deck's room: whenever the live document is not behind the store (the focus
 * round, cycle 3 fix; b3 C3-R2, VERIFICATION C2-F21). The live document is the last checkpoint
 * plus every stream entry since, and its `deck.revision` is the checkpoint's: `applyStreamEntries`
 * moves no revision (checkpoint.ts), so on the memory tier the two revisions read equal
 * between checkpoints while the live document carries the ops the store does not yet. The cycle 2
 * rule took the live document only when its revision was strictly above the store's, which never
 * held between checkpoints, so `/deck` and `/print` opened up to 2 s after a fill write or a skip
 * (10 s under a burst) served the checkpoint before it (`shapes.reload-and-viewer`,
 * `export.print.include-skipped`). A live document behind the store is a record written outside
 * the room (the CLI, an agent) the follower has not turned into entries yet: the store wins. On the
 * blob tier `syncLive` reads the store into the live document, so the choice is inert there.
 */
export function liveServesRead(
  live: LiveDocument | null,
  stored: DeckDocument,
): live is LiveDocument {
  return live !== null && live.document.deck.revision >= stored.deck.revision;
}

/**
 * The authorize, the read and the theme every viewer payload starts from: null for a caller
 * without a right, a missing deck or a deck in the trash the route did not ask for (one answer
 * for a missing and a restricted deck, SPEC-3 6.2, 6.3).
 */
async function loadShaped(data: GetDeckInput): Promise<ShapedLoad | null> {
  const { requestContext } = await import('./authorize');
  const ctx = await requestContext();
  if (data.publishToken !== undefined) ctx.publishToken = data.publishToken;
  const shape = await shapeByRole(ctx, data.deckId, data);
  if (shape.role === 'none') return null;
  let loaded = await loadDeck(data.deckId);
  if (!loaded) return null;
  if (isTrashed(loaded.document.deck) && data.includeTrashed !== true) return null;
  // the room's document when this instance holds the room and it is not behind the store: the
  // checkpointer writes the store 2 s after the last op (10 s under a burst), so the print page
  // and the viewer opened right after Slide > Skip slide or a fill write read the deck from
  // before it (docs/FOCUS.md `export.print.include-skipped`; the integrator at the cycle 2 merge,
  // for b7; the rule itself is `liveServesRead`, the cycle 3 fix for C2-F21). The store's trash
  // stamp is kept, as the editor's loader keeps it (write.ts)
  const { liveIfOpen } = await import('./room');
  const live = await liveIfOpen(loaded.servedId);
  if (liveServesRead(live, loaded.document)) {
    const { withTrashStamp } = await import('./write');
    loaded = {
      ...loaded,
      document: withTrashStamp(live.document, loaded.document.deck.trashedAt),
    };
  }
  // the parser loads once per process, only when the deck holds an html block (SPEC-3 8.4) or an
  // HtmlLayer with markup (docs/html-layers.md 4)
  const holdsHtml =
    loaded.document.deck.html?.markup !== undefined ||
    Object.values(loaded.document.slides).some(
      (slide) =>
        slide.html?.markup !== undefined || JSON.stringify(slide).includes('"type":"html"'),
    );
  if (holdsHtml) {
    const { loadPurifier } = await import('@turboslide/render/blocks/html-escape');
    await loadPurifier().catch(() => undefined);
  }
  const theme = data.theme ?? deckAppearance(loaded.document.deck);
  return { loaded, shape, theme, holdsHtml };
}

const deckInputValidator = (input: GetDeckInput): GetDeckInput => {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(input.deckId)) throw new Error('deckId must be a slug');
  if (input.publishToken !== undefined && !/^[A-Za-z0-9_-]{16,64}$/.test(input.publishToken))
    throw new Error('publishToken must be a token');
  if (input.revision !== undefined && (!Number.isInteger(input.revision) || input.revision < 0))
    throw new Error('revision must be a non negative integer');
  if (input.slides !== undefined && input.slides !== 'all' && input.slides !== 'first')
    throw new Error("slides must be 'all' or 'first'");
  if (input.card !== undefined && typeof input.card !== 'boolean')
    throw new Error('card must be a boolean');
  return input;
};

type DeckHeadInput = { deckId: string; publishToken?: string };

/**
 * How the caller may read a deck (H3, DATA-1 and DATA-V1), or null for one it may not. `via` is
 * the decision's (`open` when the deck's general access lets anyone read it).
 */
async function readerVia(data: DeckHeadInput): Promise<Via | null> {
  const { DeniedError, authorize, denialBody, requestContext } = await import('./authorize');
  const ctx = await requestContext();
  if (data.publishToken !== undefined) ctx.publishToken = data.publishToken;
  const read = await authorize(ctx, data.deckId, 'read', {
    action: 'deck.revision',
    transport: 'window',
  });
  if (read.ok) return read.via;
  // a revoked publish token travels to the page as getDeck's does (SPEC-3 6.4)
  if (read.status === 410) throw new DeniedError(410, denialBody(read, 'read'));
  return null;
}

/**
 * What the document check asks before a deck page (server/document-gate.ts): how the caller may
 * read the deck, or null for a refusal and for a deck the store does not hold, the one answer for
 * both, so a restricted deck's existence never reaches a stranger. It reads the access record and
 * the manifest's head; opening the deck's store for the same answer mirrored the deck, 59 store
 * calls for a deck of 1,000 records (docs/SPEED.md step 1).
 */
export async function deckStanding(data: DeckHeadInput): Promise<{ via: Via } | null> {
  const via = await readerVia(data);
  return via !== null && (await hasStoredDeck(data.deckId)) ? { via } : null;
}

/**
 * The revision a deck is at (gslides-parity SPEC-4 3.11; PP 5 "The Blob read path"), read from
 * the manifest after the store synced it (on Blob the open pulls a moved manifest); null for a
 * missing deck and for one the caller may not read, whose revision never reaches a stranger.
 */
async function deckHead(data: DeckHeadInput): Promise<{ revision: number } | null> {
  if ((await readerVia(data)) === null) return null;
  try {
    return { revision: await (await openDeckStore(data.deckId)).revision() };
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return null;
    throw error;
  }
}

/**
 * The revision a deck is at (`deckHead`), for a client that names it in the `getDeck` and
 * `getDeckSlides` requests' URL, which is the CDN key; null for a missing deck.
 */
export const deckRevision = createServerFn({ name: 'decks.deckRevision', method: 'GET' })
  .validator((input: { deckId: string; publishToken?: string }) => {
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(input.deckId)) throw new Error('deckId must be a slug');
    if (input.publishToken !== undefined && !/^[A-Za-z0-9_-]{16,64}$/.test(input.publishToken))
      throw new Error('publishToken must be a token');
    return input;
  })
  .handler(async ({ data }): Promise<{ revision: number } | null> => {
    if (answersRpc()) {
      try {
        setResponseHeader('Cache-Control', 'private, no-store');
      } catch {
        // outside a request: nothing to set
      }
    }
    const head = await deckHead(data);
    return head === null ? null : { revision: head.revision };
  });

/**
 * The rendered deck for the viewer routes, or null when neither the deck nor the fixture exists,
 * and null for a deck in the trash unless asked (SPEC 6.4: `/deck/<id>` of a trashed deck answers
 * 404). The payload carries no speaker notes and no skipped slides unless the route asks for
 * them (R10 C3 item 1, SPEC 6.6), so a view or embed link exposes what the rep meant to share.
 */
export const getDeck = createServerFn({ name: 'decks.getDeck', method: 'GET' })
  .validator(deckInputValidator)
  .handler(async ({ data }): Promise<DeckPayload | null> => {
    // authorize(read) first, the payload shaped by role (SPEC-3 6.2, 6.3): a caller without a
    // right gets null (the You need access page, one answer for a missing and a restricted deck)
    const shaped = await loadShaped(data);
    if (shaped === null) return null;
    const { loaded, shape, theme, holdsHtml } = shaped;
    await setDeckCacheHeaders(data, shape, loaded.document.deck.revision);
    const built = buildViewerDeck(
      data.deckId,
      loaded.servedId,
      loaded,
      {
        theme,
        slides: data.slides ?? 'all',
        notes: shape.notes,
        includeSkipped: shape.includeSkipped,
        htmlPolicy: shape.htmlPolicy,
        sheetCss: holdsHtml ? await sheetCss() : '',
      },
      await viewerAssetBase(loaded.servedId),
    );
    // the link card (GF-2.1): asked as a stranger holding this address, the same for every reader
    let card: DeckCardStanding | null = null;
    if (data.card === true) {
      const { readerCardStanding } = await import('./deck-card');
      card = await readerCardStanding(data.deckId, data.publishToken, shape.via);
    }
    return {
      deck: built.deck,
      theme,
      sprite: sprite(),
      issues: loaded.issues,
      skipped: built.skipped,
      ...(data.slides === 'first' && built.deck.slides.length > LEAD_CARDS
        ? { partial: true }
        : {}),
      ...(card === null ? {} : { card }),
    };
  });

/**
 * The HTML of every slide but the first (gslides-parity SPEC-4 3.11): the viewer asks for it once
 * it has mounted, through this GET the CDN keeps under the revision's URL, so /deck and /embed
 * carry one slide's markup and the sidebar's clones and the grid fill in when this answers (the
 * round four fixer moved the call out of the loader, where the router had streamed the answer
 * inside the document; VERIFICATION-4 finding 6). The same authorize and the same shape as
 * `getDeck`, so a reader gets the slides the payload would have carried and nothing more; null
 * for the caller who gets null there.
 */
export const getDeckSlides = createServerFn({ name: 'decks.getDeckSlides', method: 'GET' })
  .validator(deckInputValidator)
  .handler(async ({ data }): Promise<DeckSlidesPayload | null> => {
    const shaped = await loadShaped(data);
    if (shaped === null) return null;
    const { loaded, shape, theme, holdsHtml } = shaped;
    await setDeckCacheHeaders(data, shape, loaded.document.deck.revision);
    const built = buildViewerDeck(
      data.deckId,
      loaded.servedId,
      loaded,
      {
        theme,
        slides: 'rest',
        notes: shape.notes,
        includeSkipped: shape.includeSkipped,
        htmlPolicy: shape.htmlPolicy,
        sheetCss: holdsHtml ? await sheetCss() : '',
      },
      await viewerAssetBase(loaded.servedId),
    );
    const html: Record<string, string> = {};
    for (const slide of built.deck.slides) if (slide.html !== '') html[slide.id] = slide.html;
    return { revision: loaded.document.deck.revision, html };
  });
