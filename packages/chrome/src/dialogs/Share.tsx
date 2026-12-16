import {
  generalLinkIdOf,
  pruneLinkUrls,
  rememberLinkUrl,
  rememberedGeneralUrl,
} from './share-links';
import { useEffect, useRef, useState } from 'react';

import { labelFor } from '@turboslide/identity/labels';
import { isRequestPending } from '@turboslide/schema/access';
import type { GrantWho } from '@turboslide/schema/access';

import { ConfirmDialog } from '../ConfirmDialog';
import { Dialog, DialogCheck } from '../Dialog';
import { useEditorShell } from '../editor-shell-context';
import { HoldButton } from '../FocusHold';
import type {
  AccessGrantView,
  AccessLinkView,
  AccessRequestView,
  EditorAccess,
  EditorCapability,
  EditorRole,
  IdentityView,
} from '../editor-shell';
import { Icon } from '../icons';
import { cn } from '../lib/cn';
import { DIALOGS, SNACKBARS } from '../menus/strings';
import {
  IdentityChip,
  TrustMark,
  nameOf,
  trustMarkOf,
  trustWordOf,
} from '../presence/IdentityChip';
import { meOf } from '../presence/presence-model';
import { Select } from '../Select';
import type { SelectOption } from '../Select';
import { tipProps } from '../Tooltip';

import './share.css';

/**
 * The Share dialog (gslides-parity SPEC-3 0.16, 6.5, 9.3; research 09 3.6, 8.5; docs/FOCUS.md 2.7
 * and section 5 rank 1; docs/archive/rounds/PRODUCT.md section 2 rank 3): two stages at a fixed width of 520.
 *
 * The seller's stage first: the General access dropdown (Restricted, Anyone with the link) with the
 * role dropdown beside it (Viewer, Commenter, Editor), one sentence under them that states what the
 * chosen access does on this deployment, the address in a read only field with the one Copy link
 * beside it, a checkbox that swaps the address for the present link, the people rows when any
 * exist, Done. The address is the link for the selected access: under Anyone with the link the
 * tokenized general link `share.setGeneralAccess` answers, minted by the first Copy link and
 * remembered on this browser (`linkUrl`), and Copy link copies that field; under Restricted the
 * deck's own `/edit/<id>` address with the sentence that only you can open it. Behind one row,
 * More (Settings while open): Add people by email with the role dropdown, Notify people and the
 * message; the requests band; the people list (the owner first, then each grant with its chip,
 * a per row dropdown with the roles, Transfer ownership, Add expiration and Remove access); the
 * three link rows of the focus round (View link, Present link, Edit link) with their Created dates,
 * each minted on the first Copy link and remembered so a second copy sends the same address; the
 * links list with Rotate and Revoke; Stop sharing; the gear's five switches for the owner; Publish
 * to the web. The two footer sentences of the parity rounds left: the sentence under the dropdown
 * carries the deployment's mode. The own row reads You (rank 4). The first Share on a browser with
 * no display name asks for one ("Your name, shown to collaborators"), once per browser, in a band at
 * the head of the body (`ShareNameAsk`): the dialog itself opens on the page's record at once, so
 * a person by link meets the dialog the owner meets. The people round's fix round moved the ask
 * here from a modal prompt that stood in the dialog's place: to a driver waiting for
 * `dialog.share` that prompt read as a 48 s open (VERIFICATION.md, People round pass 1, finding 4).
 * Every write is one `share.*` action based on the freshest revision the dialog knows and retried
 * once on a conflict after a re-read (SPEC-3 6.4 "re-read and retry").
 *
 * The record the dialog reads. The shell's `input.access` when the page carries it; else, on a
 * saved deck, the dialog reads `GET /api/access/<deckId>` itself, which is how the page of `/new`
 * shows its record right after the first write created it (the page keeps its draft payload until
 * a reload, `audit-present` row 17: the dialog with no role control). The same read names the
 * deployment's `TURBOSLIDE_AUTHORIZE` mode. A deck with no record is the legacy open deck: its
 * rows carry the plain addresses, which are the truth for such a deck, and no note promising a
 * read only address (the words "Read only, opens on slide 1" left with the focus round).
 */
const ROLES: ReadonlyArray<{ value: EditorRole; label: string }> = [
  { value: 'viewer', label: DIALOGS.share.roles.viewer },
  { value: 'commenter', label: DIALOGS.share.roles.commenter },
  { value: 'editor', label: DIALOGS.share.roles.editor },
];

/** The General access field's two rows. */
const MODES: ReadonlyArray<SelectOption<'restricted' | 'link'>> = [
  { value: 'restricted', label: DIALOGS.share.restricted },
  { value: 'link', label: DIALOGS.share.anyoneWithLink },
];

const EXPIRY_DAYS: ReadonlyArray<{ id: string; label: string; days: number | null }> = [
  { id: 'none', label: DIALOGS.share.expiry.none, days: null },
  { id: '7', label: DIALOGS.share.expiry.days7, days: 7 },
  { id: '30', label: DIALOGS.share.expiry.days30, days: 30 },
  { id: '90', label: DIALOGS.share.expiry.days90, days: 90 },
];

export type ShareLinkRowId = 'view' | 'present' | 'edit';

/** The label of the general access link (packages/store/src/access-store.ts GENERAL_LINK_LABEL). */
export const GENERAL_LINK_LABEL = 'Anyone with the link';

/**
 * The three link rows (docs/FOCUS.md 2.7, the rows `share.copy-view-link`,
 * `share.copy-present-link`, `share.copy-edit-link`): the label is the one the minted link carries
 * on the record, so the rows find their links again; `note` is the role word beside the label.
 */
export const LINK_ROWS: ReadonlyArray<{
  id: ShareLinkRowId;
  label: string;
  role: EditorRole;
  note: string;
}> = [
  { id: 'view', label: DIALOGS.share.viewLink, role: 'viewer', note: DIALOGS.share.roles.viewer },
  {
    id: 'present',
    label: DIALOGS.share.presentLink,
    role: 'viewer',
    note: `${DIALOGS.share.roles.viewer}, opens as a show`,
  },
  { id: 'edit', label: DIALOGS.share.editLink, role: 'editor', note: DIALOGS.share.roles.editor },
];

/**
 * The plain addresses of a deck with no access record (a checkout, a legacy open deck): the
 * viewer, the show and the editor. They are the truth for such a deck, where anyone with the
 * address is an editor, so the edit row says so and the view row promises nothing.
 */
export function shareLinks(
  origin: string,
  deckId: string,
): ReadonlyArray<{ id: ShareLinkRowId; label: string; url: string; note?: string }> {
  const id = encodeURIComponent(deckId);
  return [
    { id: 'view', label: DIALOGS.share.viewLink, url: `${origin}/deck/${id}` },
    {
      id: 'present',
      label: DIALOGS.share.presentLink,
      url: `${origin}/deck/${id}?present=1`,
      note: 'Opens as a show',
    },
    {
      id: 'edit',
      label: DIALOGS.share.editLink,
      url: `${origin}/edit/${id}`,
      note: DIALOGS.share.anyoneCanEdit,
    },
  ];
}

/** The address a row hands out for a minted link: the Present link carries `?present=1` (routes/s.$token.ts). */
export function rowAddress(rowId: ShareLinkRowId, url: string): string {
  return rowId === 'present' ? `${url}${url.includes('?') ? '&' : '?'}present=1` : url;
}

/** True while a link can be exchanged: not revoked and not past its expiry. */
export function linkIsLive(link: AccessLinkView, now: number = Date.now()): boolean {
  if (link.revokedAt !== undefined && link.revokedAt !== null) return false;
  if (link.expiresAt !== undefined && link.expiresAt !== null)
    return new Date(link.expiresAt).getTime() > now;
  return true;
}

/** The live links a row minted, newest first. */
export function liveLinksFor(
  links: ReadonlyArray<AccessLinkView> | undefined,
  label: string,
  now: number = Date.now(),
): AccessLinkView[] {
  return (links ?? [])
    .filter((link) => link.label === label && linkIsLive(link, now))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* the addresses this browser minted, by deck and link id (share-links.ts); re exported for the
   dialog's tests and the callers that reached them here */
export { LINK_URLS_KEY, pruneLinkUrls, readLinkUrls, rememberLinkUrl } from './share-links';

/** The 409 a share write meets when the record moved under it (SPEC-3 6.4; server/access.ts). */
export function isShareConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /re-read and retry|changed since they were read|is stale/i.test(message);
}

/**
 * The revision the 409 sentence names ("the access record is at revision 2, not 1; re-read and
 * retry", apps/cli/src/records/access.ts), or the `currentRevision` on the error, so the retry
 * bases on the server's revision even when the route's re-read answers an older one (the focus
 * round, VERIFICATION.md pass 2 F-share-copy: the second Copy link of a session was refused as
 * stale and the retry repeated the refused base).
 */
export function conflictRevision(error: unknown): number | null {
  const carried = (error as { currentRevision?: unknown } | null)?.currentRevision;
  if (typeof carried === 'number' && Number.isInteger(carried) && carried >= 0) return carried;
  const message = error instanceof Error ? error.message : String(error);
  const match = /is at revision (\d+), not \d+/.exec(message);
  return match === null ? null : Number(match[1]);
}

export type AuthorizeMode = 'shadow' | 'enforce';

/**
 * The sentence naming the deployment's mode (docs/FOCUS.md section 5 rank 1: "the dialog says
 * which mode the deployment runs"). In shadow mode the roles are shown and logged and the server
 * refuses nothing, so the dialog says so instead of promising a restriction.
 */
export function authorizeSentence(mode: AuthorizeMode | undefined): string | null {
  if (mode === 'shadow')
    return 'Sharing is not enforced on this deployment: the roles here are shown and logged, anyone with the address can open the presentation, and a change from any browser is accepted.';
  if (mode === 'enforce')
    return 'Sharing is enforced on this deployment: only people with access or a link can open the presentation.';
  return null;
}

/**
 * The sentence under the access dropdown (rank 3): what the chosen access does on this deployment,
 * in one line. The mode's words replace the footer paragraph of the parity rounds.
 */
export function accessSentence(
  mode: 'restricted' | 'link' | 'open',
  role: EditorRole,
  _authorize: AuthorizeMode | undefined,
  alone = false,
): string {
  if (mode === 'open') return LEGACY_SENTENCE;
  if (mode === 'link') {
    /* one statement, no instruction after it (docs/archive/rounds/POLISH.md item 78) */
    if (role === 'editor') return 'Anyone with the link can open and edit this presentation';
    if (role === 'commenter') return 'Anyone with the link can open it and leave comments';
    return 'Anyone with the link can open it and cannot change it';
  }
  return alone ? RESTRICTED_SENTENCE : RESTRICTED_SHARED_SENTENCE;
}

/**
 * The sentence under Restricted for the owner of a deck no person and no live link opens
 * (docs/archive/rounds/POLISH.md item 96).
 */
export const RESTRICTED_SENTENCE = 'Only you can open this presentation';

/**
 * The sentence under Restricted for anyone else, and for the owner once a person or a live link
 * opens the deck: "Only you" was shown to an edit link's holder on a deck with three links and an
 * invite (post-deploy review).
 */
export const RESTRICTED_SHARED_SENTENCE = 'Only people with access can open this presentation';

/** True for the owner of a deck that no grant and no live link opens: the one reader of "Only you". */
export function opensAlone(owner: boolean, access: EditorAccess | undefined): boolean {
  if (!owner || access === undefined) return false;
  return (
    (access.grants ?? []).length === 0 && !(access.links ?? []).some((link) => linkIsLive(link))
  );
}

/** `Sep 28, 2026`: the product's date form for a link's Created and Expires (item 96). */
export function shareDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** What `GET /api/access/<deckId>` answers (routes/api/access.$.ts): the record shaped for the caller, the standing, the mode. */
export type AccessRecordJson = {
  deckId: string;
  owner: string | null;
  pendingOwner?: { principalId: string | null } | null;
  generalAccess: { mode: 'restricted' | 'link' | 'open'; role: EditorRole };
  grants?: ReadonlyArray<{
    principalId: string | null;
    email: string | null;
    role: EditorRole;
    invitedAt: string;
    acceptedAt: string | null;
    expiresAt: string | null;
  }>;
  links?: ReadonlyArray<{
    id: string;
    role: EditorRole;
    label?: string;
    createdAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
    useCount?: number;
  }>;
  requests?: ReadonlyArray<{
    id: string;
    principalId: string | null;
    email: string | null;
    role: EditorRole;
    message?: string;
    askedAt: string;
    respondedAt: string | null;
  }>;
  settings?: EditorAccess['settings'];
  revision?: number;
};

export type AccessAnswerJson = {
  record: AccessRecordJson;
  role: EditorRole | null;
  via: EditorAccess['via'] | null;
  capabilities: ReadonlyArray<EditorCapability>;
  authorize?: AuthorizeMode;
};

export type FetchedAccess = {
  view: EditorAccess;
  role: EditorRole | null;
  capabilities: ReadonlyArray<EditorCapability>;
  authorize: AuthorizeMode | undefined;
};

/**
 * The view of a principal the record names (docs/archive/rounds/PEOPLE.md 3.10): the resolved view of the page's
 * `identities` map (the name, the trust, the mark and, for a sharer, the address), else the
 * least a reader can be told from the id alone until the route's answer carries the map: the
 * generated label and the trust the id's prefix gives.
 */
function viewOf(
  principalId: string,
  identities: Readonly<Record<string, IdentityView>> | undefined,
): IdentityView {
  const resolved = identities?.[principalId];
  if (resolved !== undefined) return resolved;
  const account = principalId.startsWith('usr_');
  return {
    principalId,
    label: labelFor(principalId),
    trust: account ? 'verified' : 'label',
    kind: account ? 'account' : 'anonymous',
  };
}

/** The record as the dialog draws it, from the route's JSON (the mapping the editor page makes for `input.access`). */
export function accessViewOfRecord(
  record: AccessRecordJson,
  options: {
    signedIn: boolean;
    via?: EditorAccess['via'] | null;
    now?: number;
    /** the resolved people of the page payload, by principal id (docs/archive/rounds/PEOPLE.md 3.8, 3.10) */
    identities?: Readonly<Record<string, IdentityView>>;
  } = {
    signedIn: false,
  },
): EditorAccess {
  const now = options.now ?? Date.now();
  const identities = options.identities;
  return {
    revision: record.revision ?? 0,
    owner: record.owner === null ? null : viewOf(record.owner, identities),
    pendingOwner:
      record.pendingOwner === undefined ||
      record.pendingOwner === null ||
      record.pendingOwner.principalId === null
        ? null
        : viewOf(record.pendingOwner.principalId, identities),
    generalAccess: record.generalAccess,
    grants: (record.grants ?? []).map((grant) => ({
      ...(grant.principalId !== null ? { principal: viewOf(grant.principalId, identities) } : {}),
      ...(grant.email !== null ? { email: grant.email } : {}),
      role: grant.role,
      invitedAt: grant.invitedAt,
      ...(grant.acceptedAt !== null ? { acceptedAt: grant.acceptedAt } : {}),
      expiresAt: grant.expiresAt,
      status:
        grant.acceptedAt === null
          ? ('pending' as const)
          : grant.expiresAt !== null && Date.parse(grant.expiresAt) < now
            ? ('expired' as const)
            : ('active' as const),
    })),
    links: (record.links ?? [])
      .filter((link) => link.revokedAt === null)
      .map((link) => ({
        id: link.id,
        role: link.role,
        ...(link.label !== undefined ? { label: link.label } : {}),
        createdAt: link.createdAt,
        expiresAt: link.expiresAt,
        revokedAt: link.revokedAt,
        ...(link.useCount !== undefined ? { useCount: link.useCount } : {}),
      })),
    requests: (record.requests ?? [])
      .filter((request) => isRequestPending(request, now))
      .map((request) => ({
        id: request.id,
        ...(request.principalId !== null
          ? { principal: viewOf(request.principalId, identities) }
          : {}),
        ...(request.email !== null ? { email: request.email } : {}),
        role: request.role,
        ...(request.message !== undefined ? { message: request.message } : {}),
        askedAt: request.askedAt,
      })),
    ...(record.settings === undefined ? {} : { settings: record.settings }),
    published: null,
    /* the claim is the deployment admin's alone (security hotfix H3, DATA-V3: any signed in
       person took an unowned deck, production's seed deck among them) */
    claimable: record.owner === null && options.signedIn && options.via === 'admin',
    ...(options.via !== undefined && options.via !== null ? { via: options.via } : {}),
  };
}

/**
 * What the last share write on this page answered, by deck: the revision, and the record when the
 * answer carried a whole one (`share.createLink` and the other record actions answer `record`).
 * A dialog is mounted anew on every open (the rows close it with Done after a copy), and the
 * page's own record (`input.access`) follows the stream's `access` event, which on the blob tier
 * is process local, while `/api/access/<id>` can answer another instance's entry for a moment; so
 * a reopened dialog reads here first and bases its write on the highest revision it knows, and
 * finds the link the previous open minted instead of minting a second one (the cycle 2 preview:
 * the Present row's Copy link right after the View row's mint was refused with "the access record
 * is at revision 1, not 0", and the View row's second copy minted a second token).
 */
const answered = new Map<string, { revision: number; view?: EditorAccess }>();

/** The revision and record the last write on this page answered for a deck. */
export function answeredAccess(deckId: string): { revision: number; view?: EditorAccess } | null {
  return answered.get(deckId) ?? null;
}

/** Forgets what the writes answered (a test, a deck that left the page). */
export function forgetAnsweredAccess(deckId?: string): void {
  if (deckId === undefined) answered.clear();
  else answered.delete(deckId);
}

/** Records a write's answer: the revision always, the record when the answer carried a whole one. */
export function noteAnsweredAccess(
  deckId: string,
  result: unknown,
  options: { signedIn: boolean; via?: EditorAccess['via'] | null } = { signedIn: false },
): void {
  const record = (result as { record?: unknown } | null)?.record;
  if (record === null || typeof record !== 'object') return;
  const revision = (record as { revision?: unknown }).revision;
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0) return;
  const current = answered.get(deckId);
  if (current !== undefined && current.revision > revision) return;
  const whole =
    typeof (record as { deckId?: unknown }).deckId === 'string' &&
    'owner' in (record as object) &&
    typeof (record as { generalAccess?: unknown }).generalAccess === 'object';
  const view = whole
    ? accessViewOfRecord(record as AccessRecordJson, {
        signedIn: options.signedIn,
        ...(options.via === undefined ? {} : { via: options.via }),
      })
    : current?.view;
  answered.set(deckId, { revision, ...(view === undefined ? {} : { view }) });
}

/**
 * The record the dialog draws and bases on: the newest by revision of the page's, the route's and
 * the last answered one, carrying the page's standing (`via`, `published`, `claimable`) when a
 * later record wins, since a write's answer names no caller.
 */
export function newestAccess(
  ...candidates: ReadonlyArray<EditorAccess | undefined>
): EditorAccess | undefined {
  const present = candidates.filter((view): view is EditorAccess => view !== undefined);
  const first = present[0];
  if (first === undefined) return undefined;
  const newest = present.reduce((best, view) => (view.revision > best.revision ? view : best));
  if (newest === first) return first;
  return {
    ...newest,
    ...(first.via !== undefined ? { via: first.via } : {}),
    ...(first.published !== undefined ? { published: first.published } : {}),
    ...(first.claimable !== undefined ? { claimable: first.claimable } : {}),
    ...(first.linkUrl !== undefined ? { linkUrl: first.linkUrl } : {}),
  };
}

/**
 * Reads the caller's standing and the record from the studio's route, past whatever the page
 * carried: the fresh revision every write bases on, the mode of the deployment, and the record of
 * a deck the page still holds as a draft. Null when the route refuses or is unreachable.
 */
export async function loadAccess(
  deckId: string,
  options: { signedIn: boolean; fetchFn?: typeof fetch } = { signedIn: false },
): Promise<FetchedAccess | null> {
  const fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
  if (fetchFn === undefined) return null;
  try {
    const response = await fetchFn(`/api/access/${encodeURIComponent(deckId)}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    });
    if (!response.ok) return null;
    const answer = (await response.json()) as AccessAnswerJson;
    if (answer === null || typeof answer !== 'object' || answer.record === undefined) return null;
    return {
      view: accessViewOfRecord(answer.record, { signedIn: options.signedIn, via: answer.via }),
      role: answer.role,
      capabilities: answer.capabilities ?? [],
      authorize: answer.authorize,
    };
  } catch {
    return null;
  }
}

/** The word of a grant's chip: Pending, Expired or nothing. */
export function grantStatus(
  grant: AccessGrantView,
  now: number = Date.now(),
): 'pending' | 'expired' | null {
  if (grant.status === 'expired') return 'expired';
  if (grant.status === 'pending') return 'pending';
  if (
    grant.expiresAt !== undefined &&
    grant.expiresAt !== null &&
    new Date(grant.expiresAt).getTime() < now
  )
    return 'expired';
  if (grant.acceptedAt === undefined && grant.principal === undefined) return 'pending';
  return null;
}

/** An ISO date `days` from now, for Add expiration (at most one year). */
export function expiryDate(days: number, now: number = Date.now()): string {
  return new Date(now + Math.min(days, 365) * 86_400_000).toISOString();
}

function who(grant: AccessGrantView): string {
  return grant.principal !== undefined ? nameOf(grant.principal) : (grant.email ?? '');
}

function whoKey(grant: AccessGrantView): string {
  return grant.principal?.principalId ?? grant.email ?? '';
}

/**
 * The person a share action names, in the actions' shape (`grantWhoSchema`): the principal, else
 * the address. The bare key was refused as "invalid input at /who", so a person row's role,
 * expiry, removal and transfer never reached the server.
 */
export function grantWhoOf(grant: AccessGrantView): GrantWho {
  return grant.principal !== undefined
    ? { principalId: grant.principal.principalId }
    : { email: grant.email ?? '' };
}

/** The sentence of the draft's dialog: nothing to share before the first write saves the deck. */
export const DRAFT_SENTENCE =
  'Links appear once the presentation is saved. The first change saves it.';

/** The sentence under the plain addresses of a deck with no record. */
export const LEGACY_SENTENCE = 'Anyone with the address can open and edit this presentation.';

export function ShareDialog() {
  const shell = useEditorShell();
  const { input } = shell;
  const origin = input.origin ?? (typeof window === 'undefined' ? '' : window.location.origin);
  const title = input.document.deck.title;
  const draft = input.save?.draft === true;
  const signedIn = input.account?.signedIn === true;
  /* the route's answer: null while it loads, 'failed' when it refused or could not be reached */
  const [fetched, setFetched] = useState<FetchedAccess | 'failed' | null>(null);
  /* the highest revision a write answered or a read carried, the base of the next write; the
     writes of earlier opens of this page count too (answeredAccess) */
  const [known, setKnown] = useState(() => answeredAccess(input.deckId)?.revision ?? 0);
  useEffect(() => {
    if (draft) return undefined;
    let live = true;
    void loadAccess(input.deckId, { signedIn }).then((got) => {
      if (!live) return;
      setFetched(got ?? 'failed');
      if (got !== null) setKnown((current) => Math.max(current, got.view.revision));
    });
    return () => {
      live = false;
    };
  }, [input.deckId, draft, signedIn]);

  const loaded: FetchedAccess | null = fetched === null || fetched === 'failed' ? null : fetched;
  /* the newest record this page knows: the page's, the route's, or the one the last write answered */
  const access: EditorAccess | undefined = newestAccess(
    input.access,
    loaded?.view,
    answeredAccess(input.deckId)?.view,
  );
  const capabilities: ReadonlyArray<EditorCapability> | undefined =
    input.capabilities ?? (input.access === undefined ? loaded?.capabilities : undefined);
  const authorize = loaded?.authorize;
  const may = (capability: 'share' | 'settings' | 'publish' | 'transfer') =>
    capabilities === undefined || capabilities.includes(capability);
  const role = input.role ?? loaded?.role ?? undefined;
  const owner = access?.via === 'owner' || role === 'owner';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emails, setEmails] = useState('');
  const [inviteRole, setInviteRole] = useState<EditorRole>('viewer');
  const [notify, setNotify] = useState(true);
  const [message, setMessage] = useState('');
  const [review, setReview] = useState(false);
  const [gear, setGear] = useState(false);
  /* the general link's address: the page's, else the one this browser remembers for a live
     general link (the creation handed the token, or an earlier Copy link minted it; FR1), so the
     field holds the address at the first open and Copy link copies it without rotating it */
  const [linkUrl, setLinkUrl] = useState<string | null>(
    () => access?.linkUrl ?? rememberedGeneralUrl(input.deckId, access?.links ?? []),
  );
  const [expiring, setExpiring] = useState<string | null>(null);
  /* the second stage (rank 3): Add people, the requests, the link rows, the links, the gear */
  const [more, setMore] = useState(false);
  /* Open as a slideshow: the address field reads the present link */
  const [asShow, setAsShow] = useState(false);
  /* the display name is asked by the title row's plate on the first write (TitleRow.css, the
     name prompt the route opens), never by Share (docs/NEXT.md 4.1.3 item 17, the row
     share.dialog.ruled-rows; audit-brand-surfaces rank 21: the dialog opened with a prompt the
     reader did not ask for) */
  const account = input.account;
  /* the one own identity every surface reads (docs/archive/rounds/PEOPLE.md 3.11) */
  const me = meOf({ account, presence: input.presence }) ?? undefined;
  /** The name a row shows (rank 4): You for this browser's own principal. */
  const personName = (identity: IdentityView): string =>
    me !== undefined && identity.principalId === me.principalId ? 'You' : nameOf(identity);

  /* the copy leaves the focus where it is: a Copy link, Rotate or Send pressed for a write keeps
     it through the write (FocusHold.tsx), and a focus a leaving row dropped goes to the card's
     landing (Dialog.tsx). It went to Done after a copy (b4.md fix round FR1; VERIFICATION.md pass 1
     F8, when the busy state dropped it to the body), where the next Space or Enter closed the
     dialog (the keyboard verifier's final pass 3 on the dropdown round, F1) */
  const copy = (url: string) => {
    navigator.clipboard
      .writeText(url)
      .then(() => shell.say(SNACKBARS.linkCopied))
      .catch(() => shell.say(url));
  };
  const close = () => shell.closeDialog();

  const baseRevision = (): number =>
    Math.max(access?.revision ?? 0, known, answeredAccess(input.deckId)?.revision ?? 0);

  const noteAnswer = (result: unknown): void => {
    const record = (result as { record?: { revision?: number } } | null)?.record;
    if (record !== undefined && typeof record.revision === 'number')
      setKnown((current) => Math.max(current, record.revision ?? 0));
    noteAnsweredAccess(input.deckId, result, { signedIn, via: access?.via ?? null });
  };

  /**
   * One share write, based on the freshest revision the dialog knows; a conflict re-reads the
   * record through the route and retries once on its revision (SPEC-3 6.4).
   */
  const write = (
    action: string,
    payload: Record<string, unknown>,
    done?: (result: unknown) => void,
  ) => {
    if (busy || access === undefined) return;
    setBusy(true);
    setError(null);
    const attempt = (base: number) =>
      input.dispatch(action as never, { id: input.deckId, baseRevision: base, ...payload });
    void (async () => {
      try {
        let result: unknown;
        try {
          result = await attempt(baseRevision());
        } catch (first: unknown) {
          if (!isShareConflict(first)) throw first;
          // the server's revision from the refusal itself, then the route's re-read (which can
          // still answer an older copy for a moment); the retry bases on the highest of the two
          const named = conflictRevision(first);
          const fresh = await loadAccess(input.deckId, { signedIn });
          if (fresh === null && named === null) throw first;
          if (fresh !== null) setFetched(fresh);
          const base = Math.max(fresh?.view.revision ?? 0, named ?? 0, baseRevision());
          setKnown((current) => Math.max(current, base));
          noteAnsweredAccess(input.deckId, { record: { revision: base } });
          result = await attempt(base);
        }
        noteAnswer(result);
        done?.(result);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const invite = () => {
    const list = emails
      .split(/[\s,;]+/)
      .map((each) => each.trim())
      .filter((each) => each !== '');
    if (list.length === 0) return;
    write(
      'share.invite',
      {
        emails: list,
        role: inviteRole,
        notify,
        ...(message.trim() === '' ? {} : { message: message.trim() }),
      },
      () => {
        setEmails('');
        setMessage('');
        shell.say(list.length === 1 ? 'Invitation sent' : `${list.length} invitations sent`);
      },
    );
  };

  const doneAction = {
    label: DIALOGS.share.done,
    primary: true,
    onClick: shell.closeDialog,
    control: 'dialog.share.done',
    doc: 'Closes the dialog',
  };

  /* the draft of /new before its first write: nothing exists in the store to share yet */
  if (draft && access === undefined) {
    return (
      <Dialog
        title={DIALOGS.share.title(title)}
        onClose={close}
        width={520}
        control="dialog.share"
        className="ts-share"
        actions={[doneAction]}
      >
        <p className="ts-share-draft" data-control="dialog.share.draft">
          {DRAFT_SENTENCE}
        </p>
      </Dialog>
    );
  }

  /* a saved deck whose record is still on its way from the route, or could not be read */
  if (access === undefined) {
    const failed = fetched === 'failed';
    const links = shareLinks(origin, input.deckId);
    return (
      <Dialog
        title={DIALOGS.share.title(title)}
        onClose={close}
        width={520}
        control="dialog.share"
        className="ts-share"
        actions={[doneAction]}
      >
        {failed ? (
          <section aria-labelledby="ts-share-links">
            <h3 id="ts-share-links" className="ts-dialog-field-label">
              Links
            </h3>
            <ul className="ts-dialog-list pt-scroll">
              {links.map((link) => (
                <li
                  key={link.id}
                  className="ts-dialog-row"
                  data-control={`dialog.share.${link.id}`}
                >
                  <span className="ts-dialog-row-title">
                    <b>{link.label}</b>
                    {link.note !== undefined ? (
                      <span className="ts-dialog-hint"> · {link.note}</span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className="pt-ib is-text"
                    data-control={`dialog.share.${link.id}.copy`}
                    onClick={() => copy(link.url)}
                    {...tipProps({ name: DIALOGS.share.copyLink, doc: link.url })}
                  >
                    <span className="pt-lb">{DIALOGS.share.copyLink}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p
              className="ts-share-quiet ts-share-legacy-sentence"
              data-control="dialog.share.unread"
            >
              The sharing settings could not be read; the addresses above open the presentation for
              anyone who may open it.
            </p>
          </section>
        ) : (
          <div className="ts-share-loading" data-control="dialog.share.loading" aria-busy="true">
            <span className="ts-share-quiet">Reading who has access</span>
          </div>
        )}
      </Dialog>
    );
  }

  const requests = access.requests ?? [];
  const grants = access.grants ?? [];
  const links = (access.links ?? []).filter(
    (link) => link.revokedAt === undefined || link.revokedAt === null,
  );
  const mode = access.generalAccess.mode;
  const legacy = mode === 'open';
  const canShare = may('share');
  const plain = shareLinks(origin, input.deckId);
  const editAddress =
    plain.find((link) => link.id === 'edit')?.url ?? `${origin}/edit/${input.deckId}`;
  const viewAddress =
    plain.find((link) => link.id === 'view')?.url ?? `${origin}/deck/${input.deckId}`;

  /**
   * The address of the first stage (rank 3): the tokenized general link under Anyone with the
   * link (empty until this browser has minted or received it), the deck's own edit address under
   * Restricted and for a legacy deck; the present link with Open as a slideshow.
   */
  const generalAddress = (): string => {
    if (mode === 'link')
      return linkUrl === null ? '' : asShow ? rowAddress('present', linkUrl) : linkUrl;
    if (asShow) return `${viewAddress}?present=1`;
    return editAddress;
  };
  const address = generalAddress();

  /**
   * Remembers the address a `share.setGeneralAccess` answer minted (a `url`, shown once) under the
   * general link's id, which the answer's record names (the action answers the record, not the
   * link), and answers the address. Every path that can mint the general link goes through it, so
   * after a reload the field holds the address and Copy link copies it instead of rotating the
   * link already sent. Before this the mode change kept the address in state alone (the realtime
   * round's fix round 2, build/r1.md R1-R4g; the row share.dialog.grant-email-line).
   */
  const rememberGeneral = (result: unknown): string | undefined => {
    const answer = result as {
      url?: string;
      link?: { id?: string };
      record?: { links?: Parameters<typeof generalLinkIdOf>[0] };
    };
    if (answer.url === undefined) return undefined;
    const id = answer.link?.id ?? generalLinkIdOf(answer.record?.links ?? []);
    if (id !== null) rememberLinkUrl(input.deckId, id, answer.url);
    return answer.url;
  };

  /** Copy link (rank 3): the field's address; under a link mode with no address yet it mints one. */
  const generalCopy = () => {
    if (address !== '') {
      copy(address);
      return;
    }
    if (mode === 'link' && links[0] !== undefined) {
      /* the token is never shown twice: rotate to mint a fresh one, fill the field and copy it */
      write('share.rotateLink', { linkId: links[0].id }, (result) => {
        const answer = result as { url?: string; link?: { id?: string } };
        if (answer.url !== undefined) {
          if (answer.link?.id !== undefined)
            rememberLinkUrl(input.deckId, answer.link.id, answer.url);
          setLinkUrl(answer.url);
          copy(asShow ? rowAddress('present', answer.url) : answer.url);
        }
      });
      return;
    }
    if (mode === 'link') {
      write(
        'share.setGeneralAccess',
        { mode: 'link', role: access.generalAccess.role },
        (result) => {
          const url = rememberGeneral(result);
          if (url !== undefined) {
            setLinkUrl(url);
            copy(asShow ? rowAddress('present', url) : url);
          }
        },
      );
      return;
    }
    copy(editAddress);
  };

  /* the link rows of the second stage: the plain addresses of a legacy deck, else the row's live
     link this browser minted, else a new link with the row's role and label (docs/FOCUS.md 2.7) */
  const copyRow = (row: (typeof LINK_ROWS)[number]) => {
    if (legacy) {
      const found = plain.find((link) => link.id === row.id);
      if (found !== undefined) copy(found.url);
      return;
    }
    const mine = liveLinksFor(access.links, row.label);
    const remembered = pruneLinkUrls(
      input.deckId,
      (access.links ?? []).filter((link) => linkIsLive(link)).map((link) => link.id),
    );
    const known = mine.map((link) => remembered[link.id]).find((url) => url !== undefined);
    if (known !== undefined) {
      copy(rowAddress(row.id, known));
      return;
    }
    const live = mine[0];
    if (live !== undefined) {
      /* the row's link exists and this browser never held its token: a rotation hands a fresh
         one and the old address dies, instead of a second link under the same label (item 96:
         More listed every link three times) */
      write('share.rotateLink', { linkId: live.id }, (result) => {
        const answer = result as { url?: string; link?: { id?: string } };
        if (answer.url === undefined) return;
        if (answer.link?.id !== undefined)
          rememberLinkUrl(input.deckId, answer.link.id, answer.url);
        copy(rowAddress(row.id, answer.url));
      });
      return;
    }
    write('share.createLink', { role: row.role, label: row.label }, (result) => {
      const answer = result as { url?: string; link?: { id?: string } };
      if (answer.url === undefined) return;
      if (answer.link?.id !== undefined) rememberLinkUrl(input.deckId, answer.link.id, answer.url);
      copy(rowAddress(row.id, answer.url));
    });
  };

  /** Copy for a link of the table: the address this browser remembers, else a rotation that hands a fresh one. */
  const copyLink = (link: AccessLinkView) => {
    const remembered = pruneLinkUrls(
      input.deckId,
      (access.links ?? []).filter((each) => linkIsLive(each)).map((each) => each.id),
    );
    const rowId = LINK_ROWS.find((row) => row.label === link.label)?.id ?? 'view';
    const known = remembered[link.id];
    if (known !== undefined) {
      copy(rowId === 'present' ? rowAddress('present', known) : known);
      return;
    }
    write('share.rotateLink', { linkId: link.id }, (result) => {
      const answer = result as { url?: string; link?: { id?: string } };
      if (answer.url === undefined) return;
      if (answer.link?.id !== undefined) rememberLinkUrl(input.deckId, answer.link.id, answer.url);
      if (link.label === GENERAL_LINK_LABEL) setLinkUrl(answer.url);
      copy(rowId === 'present' ? rowAddress('present', answer.url) : answer.url);
    });
  };
  const showRows = legacy || canShare;
  const sentence = accessSentence(
    mode,
    access.generalAccess.role,
    authorize,
    opensAlone(owner, access),
  );
  /**
   * One live link of the table: its label, its role, its dates, Copy, Rotate and Revoke. The row
   * is keyed by its place (`key`), not by the link: Rotate replaces the link with one of a new id,
   * and a row keyed by the link left the document with the focused button, so the focus went to
   * the next row (the keyboard verifier's final pass 3 on the dropdown round, F1). Kept, the row's
   * Rotate holds the focus through the rotation.
   */
  const linkRow = (link: AccessLinkView, rowId: ShareLinkRowId | 'general', key: string) => (
    <li
      key={key}
      className="ts-share-row is-link"
      data-control={rowId === 'general' ? `dialog.share.link.${link.id}` : `dialog.share.${rowId}`}
      data-link={link.id}
      data-minted={1}
    >
      {/* the name on one line, the role and the dates under it (item 96): a row with three
          buttons has no room for three columns of words, and "Anyone…" with "Created…" is what
          the seller read */}
      <span className="ts-share-row-text">
        <span className="ts-share-row-name">{link.label ?? DIALOGS.share.anyoneWithLink}</span>
        <span className="ts-share-row-meta">
          {ROLES.find((each) => each.value === link.role)?.label ?? link.role}
          {' · '}
          {DIALOGS.share.links.created} {shareDate(link.createdAt)}
          {link.expiresAt ? ` · ${DIALOGS.share.links.expires} ${shareDate(link.expiresAt)}` : ''}
        </span>
      </span>
      {canShare ? (
        <span className="ts-share-row-acts">
          <HoldButton
            className="pt-ib is-text"
            disabled={busy}
            data-control={
              rowId === 'general'
                ? `dialog.share.link.${link.id}.copy`
                : `dialog.share.${rowId}.copy`
            }
            onClick={() => copyLink(link)}
            {...tipProps({
              name: DIALOGS.share.copyLink,
              doc: 'Copies the address; a link this browser never held is rotated first',
            })}
          >
            <span className="pt-lb">{DIALOGS.share.copyLink}</span>
          </HoldButton>
          <HoldButton
            className="pt-ib is-text"
            disabled={busy}
            data-control={`dialog.share.link.${link.id}.rotate`}
            onClick={() =>
              write('share.rotateLink', { linkId: link.id }, (result) => {
                const answer = result as { url?: string; link?: { id?: string } };
                if (answer.url) {
                  if (answer.link?.id !== undefined)
                    rememberLinkUrl(input.deckId, answer.link.id, answer.url);
                  if (link.label === GENERAL_LINK_LABEL) setLinkUrl(answer.url);
                  copy(rowId === 'present' ? rowAddress('present', answer.url) : answer.url);
                }
              })
            }
            {...tipProps({
              name: DIALOGS.share.rotate,
              doc: 'A new address; the old one stops working',
            })}
          >
            <span className="pt-lb">{DIALOGS.share.rotate}</span>
          </HoldButton>
          <HoldButton
            className="pt-ib is-text"
            disabled={busy}
            data-control={`dialog.share.link.${link.id}.revoke`}
            onClick={() =>
              write('share.revokeLink', { linkId: link.id }, () => {
                if (link.label === GENERAL_LINK_LABEL) setLinkUrl(null);
              })
            }
            {...tipProps({
              name: DIALOGS.share.revoke,
              doc: 'The address stops working for everyone who has it',
            })}
          >
            <span className="pt-lb">{DIALOGS.share.revoke}</span>
          </HoldButton>
        </span>
      ) : null}
    </li>
  );
  /* the people rows of the first stage (rank 3, rank 4): the owner's row reading You, then the
     pending owner and each grant; drawn whenever the record names an owner */
  const peopleRows = access.owner !== null || grants.length > 0 || access.pendingOwner !== null;
  const addressTip = tipProps({
    name: 'Link',
    doc:
      address === ''
        ? 'Copy link creates the address for the chosen access'
        : 'The address Copy link copies; click to select it',
  });
  const moreLabel = more
    ? 'Settings'
    : requests.length === 0
      ? 'More'
      : `More · ${requests.length === 1 ? 'one request' : `${requests.length} requests`}`;

  return (
    <Dialog
      title={DIALOGS.share.title(title)}
      onClose={close}
      width={520}
      control="dialog.share"
      className="ts-share"
      actions={[doneAction]}
    >
      {access.claimable === true ? (
        <div className="ts-share-claim" data-control="dialog.share.claim">
          <span>{DIALOGS.share.claim}</span>
          <HoldButton
            className="pt-ib is-solid"
            disabled={busy || !signedIn}
            data-control="dialog.share.claim.button"
            onClick={() =>
              write('share.claim', {}, () => shell.say('You own this presentation now'))
            }
            {...tipProps({
              name: DIALOGS.share.claimButton,
              doc: signedIn
                ? 'You become the owner; the address keeps working for viewers'
                : 'Sign in first, so the presentation survives a cleared browser',
            })}
          >
            <span className="pt-lb">{DIALOGS.share.claimButton}</span>
          </HoldButton>
        </div>
      ) : null}

      {/* the first stage (rank 3): the access, its sentence, the address, the show checkbox */}
      <section className="ts-share-general" aria-label={DIALOGS.share.generalAccess}>
        <h3 className="ts-dialog-field-label">{DIALOGS.share.generalAccess}</h3>
        {legacy ? (
          <div className="ts-share-access is-restricted" data-control="dialog.share.legacy">
            <Icon name="link" />
            <span className="ts-share-general-words">{DIALOGS.share.legacy}</span>
          </div>
        ) : (
          <div
            className={cn('ts-share-access', mode === 'restricted' && 'is-restricted')}
            data-control="dialog.share.general"
          >
            <Icon name={mode === 'restricted' ? 'lock-closed' : 'link'} />
            <Select
              className="ts-share-mode"
              value={mode}
              options={MODES}
              disabled={!canShare || busy}
              label={DIALOGS.share.generalAccess}
              control="dialog.share.mode"
              onChange={(next) => {
                if (next === 'link')
                  write('share.setGeneralAccess', { mode: 'link', role: 'viewer' }, (result) =>
                    setLinkUrl(rememberGeneral(result) ?? null),
                  );
                else
                  write('share.setGeneralAccess', { mode: 'restricted' }, () => setLinkUrl(null));
              }}
              tip={{
                name: DIALOGS.share.generalAccess,
                doc:
                  mode === 'restricted'
                    ? 'Only people with access, until you pick Anyone with the link'
                    : 'No sign in needed; the link can be revoked',
              }}
            />
            {mode === 'link' ? (
              <Select
                className="ts-share-role"
                value={access.generalAccess.role}
                options={ROLES}
                disabled={!canShare || busy}
                label="Link role"
                control="dialog.share.linkRole"
                onChange={(role) =>
                  write('share.setGeneralAccess', { mode: 'link', role }, (result) =>
                    setLinkUrl(rememberGeneral(result) ?? linkUrl),
                  )
                }
                tip={{ name: 'Link role', doc: 'What anyone with the link may do' }}
              />
            ) : null}
          </div>
        )}
        <p
          className="ts-dialog-sentence"
          data-control="dialog.share.accessSentence"
          data-mode={authorize}
        >
          {sentence}
        </p>
        <div className="ts-share-address" data-control="dialog.share.addressRow">
          <input
            type="text"
            readOnly
            value={address}
            placeholder={mode === 'link' ? 'Copy link creates the address' : ''}
            aria-label="Link"
            data-control="dialog.share.address"
            {...addressTip}
            onFocus={(event) => {
              addressTip.onFocus(event);
              event.currentTarget.select();
            }}
          />
          <HoldButton
            className="pt-ib is-text"
            disabled={busy || (mode === 'link' && !canShare && address === '')}
            data-control="dialog.share.copy"
            onClick={generalCopy}
            {...tipProps({
              name: DIALOGS.share.copyLink,
              doc:
                mode === 'link'
                  ? 'Copies the link; it carries no notes and no skipped slides'
                  : 'Copies the address of this presentation',
            })}
          >
            <span className="pt-lb">{DIALOGS.share.copyLink}</span>
          </HoldButton>
        </div>
        <DialogCheck
          label="Open as a slideshow"
          checked={asShow}
          onChange={setAsShow}
          control="dialog.share.slideshow"
          doc="The address opens the presentation as a show, on slide 1"
        />
      </section>

      {/* the people rows, when any exist (rank 3): the owner first, then each grant */}
      {peopleRows ? (
        <ul
          className="ts-share-list pt-scroll"
          data-control="dialog.share.people"
          aria-label="People with access"
        >
          {access.owner ? (
            <li className="ts-share-row is-owner" data-control="dialog.share.owner">
              <IdentityChip identity={access.owner} size={24} />
              <span className="ts-share-row-who">
                <span className="ts-share-row-name">
                  {personName(access.owner)}
                  <PersonTrust identity={access.owner} />
                </span>
              </span>
              <span className="ts-share-row-chip" aria-hidden="true" />
              <span className="ts-share-row-role">{DIALOGS.share.roles.owner}</span>
            </li>
          ) : null}
          {access.pendingOwner ? (
            <li className="ts-share-row is-pending-owner" data-control="dialog.share.pendingOwner">
              <IdentityChip identity={access.pendingOwner} size={24} />
              <span className="ts-share-row-who">
                <span className="ts-share-row-name">
                  {personName(access.pendingOwner)}
                  <PersonTrust identity={access.pendingOwner} />
                </span>
              </span>
              <span className="ts-share-row-chip">{DIALOGS.share.pending}</span>
              <span className="ts-share-row-role">{DIALOGS.share.pendingOwnership}</span>
            </li>
          ) : null}
          {grants.map((grant, index) => (
            <GrantRow
              key={whoKey(grant)}
              grant={grant}
              index={index}
              name={grant.principal === undefined ? who(grant) : personName(grant.principal)}
              canShare={canShare}
              canTransfer={owner && may('transfer')}
              busy={busy}
              expiring={expiring === whoKey(grant)}
              onExpiring={(on) => setExpiring(on ? whoKey(grant) : null)}
              onRole={(next) => write('share.setRole', { who: grantWhoOf(grant), role: next })}
              onRemove={() =>
                write('share.remove', { who: grantWhoOf(grant) }, () => {
                  /* Undo over confirm (docs/REBUILD.md G7): a grant with an address is granted
                     again at its role, with no mail */
                  const email = grant.email;
                  shell.say(
                    DIALOGS.share.removed(who(grant)),
                    email === undefined
                      ? undefined
                      : {
                          label: SNACKBARS.undo,
                          run: () =>
                            write('share.invite', {
                              emails: [email],
                              role: grant.role,
                              notify: false,
                            }),
                        },
                  );
                })
              }
              onExpiry={(at) => write('share.setExpiry', { who: grantWhoOf(grant), expiresAt: at })}
              onTransfer={() =>
                write('share.transferOwnership', { to: grantWhoOf(grant) }, () =>
                  shell.say('The transfer is waiting for their answer'),
                )
              }
            />
          ))}
        </ul>
      ) : null}

      {/* the More row (rank 3): the second stage opens under it and the row reads Settings */}
      <div className="ts-share-more">
        <button
          type="button"
          className="ts-dialog-row is-button is-more"
          aria-expanded={more}
          aria-controls="ts-share-settings"
          data-control="dialog.share.more"
          onClick={() => setMore((on) => !on)}
          {...tipProps({
            name: more ? 'Settings' : 'More',
            doc: 'Add people by email, the requests, the view and present links and the settings',
          })}
        >
          <span className="ts-dialog-row-title">{moreLabel}</span>
          <Icon name="chevron-down" />
        </button>
      </div>

      {more ? (
        <div
          className="ts-share-settings"
          id="ts-share-settings"
          data-control="dialog.share.settings"
        >
          {/* the Review banner slot (9.3), present while the stage is open */}
          <div
            className={cn('ts-share-review', requests.length > 0 && 'has-requests')}
            data-control="dialog.share.review"
            data-count={requests.length}
          >
            {requests.length === 0 ? (
              <span className="ts-share-quiet">{DIALOGS.share.noPendingRequests}</span>
            ) : (
              <>
                <span>
                  {requests.length === 1
                    ? 'One person asked for access'
                    : `${requests.length} people asked for access`}
                </span>
                <button
                  type="button"
                  className="pt-ib is-text"
                  aria-expanded={review}
                  data-control="dialog.share.review.toggle"
                  onClick={() => setReview((on) => !on)}
                  {...tipProps({
                    name: DIALOGS.share.review,
                    doc: 'Who asked, for what, and your answer',
                  })}
                >
                  <span className="pt-lb">{DIALOGS.share.review}</span>
                </button>
              </>
            )}
          </div>
          {review && requests.length > 0 ? (
            <ul className="ts-share-requests pt-scroll" data-control="dialog.share.requests">
              {requests.map((request) => (
                <RequestRow
                  key={request.id}
                  request={request}
                  busy={busy}
                  onRespond={(grant, notifyThem) =>
                    write('share.respond', { requestId: request.id, grant, notify: notifyThem })
                  }
                />
              ))}
            </ul>
          ) : null}

          {/* Add people by email */}
          {canShare ? (
            <section className="ts-share-people" aria-label={DIALOGS.share.addPeople}>
              <div className="ts-share-invite">
                <input
                  type="text"
                  className="ts-share-emails"
                  value={emails}
                  placeholder={DIALOGS.share.addPeople}
                  aria-label={DIALOGS.share.addPeople}
                  data-control="dialog.share.emails"
                  autoComplete="off"
                  {...tipProps({
                    name: DIALOGS.share.addPeople,
                    doc: 'Addresses separated by commas; Enter sends',
                  })}
                  onChange={(event) => setEmails(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      invite();
                    }
                  }}
                />
                <Select
                  className="ts-share-role"
                  value={inviteRole}
                  options={ROLES}
                  label="Role"
                  control="dialog.share.inviteRole"
                  onChange={setInviteRole}
                  tip={{ name: 'Role', doc: 'Viewer, Commenter or Editor' }}
                />
                <HoldButton
                  className="pt-ib is-solid"
                  disabled={busy || emails.trim() === ''}
                  data-control="dialog.share.send"
                  onClick={invite}
                  {...tipProps({
                    name: DIALOGS.share.send,
                    doc: 'One invitation per address; the mail carries your message',
                  })}
                >
                  <span className="pt-lb">{DIALOGS.share.send}</span>
                </HoldButton>
              </div>
              <div className="ts-share-notify">
                <DialogCheck
                  label={DIALOGS.share.notifyPeople}
                  checked={notify}
                  onChange={setNotify}
                  control="dialog.share.notify"
                  doc="A mail with the link and your message"
                />
                {notify ? (
                  <input
                    type="text"
                    className="ts-share-message"
                    value={message}
                    placeholder={DIALOGS.share.message}
                    aria-label={DIALOGS.share.message}
                    data-control="dialog.share.message"
                    onChange={(event) => setMessage(event.target.value)}
                    {...tipProps({
                      name: DIALOGS.share.message,
                      doc: 'Goes in the invitation mail',
                    })}
                  />
                ) : (
                  <span className="ts-share-message is-empty" aria-hidden="true" />
                )}
              </div>
            </section>
          ) : null}

          {/* one links table (docs/archive/rounds/POLISH.md item 96; docs/FOCUS.md 2.7): the plain addresses of
              a legacy deck, else every live link once, the general link first, then the View,
              Present and Edit rows with Copy, Rotate and Revoke on a minted link and Copy link on
              one not minted yet; nothing under Restricted, where no link opens the presentation */}
          {legacy ? (
            <section className="ts-share-rows" aria-labelledby="ts-share-links">
              <h3 id="ts-share-links" className="ts-dialog-field-label">
                Links
              </h3>
              <ul className="ts-dialog-list pt-scroll" data-control="dialog.share.rows">
                {LINK_ROWS.map((row) => {
                  const found = plain.find((link) => link.id === row.id);
                  return (
                    <li
                      key={row.id}
                      className="ts-dialog-row"
                      data-control={`dialog.share.${row.id}`}
                      data-minted={0}
                    >
                      <span className="ts-dialog-row-title">
                        <b>{row.label}</b>
                        {found?.note !== undefined ? (
                          <span className="ts-dialog-hint"> · {found.note}</span>
                        ) : null}
                      </span>
                      <HoldButton
                        className="pt-ib is-text"
                        disabled={busy}
                        data-control={`dialog.share.${row.id}.copy`}
                        onClick={() => copyRow(row)}
                        {...tipProps({ name: DIALOGS.share.copyLink, doc: found?.url ?? '' })}
                      >
                        <span className="pt-lb">{DIALOGS.share.copyLink}</span>
                      </HoldButton>
                    </li>
                  );
                })}
              </ul>
              <p
                className="ts-share-quiet ts-share-legacy-sentence"
                data-control="dialog.share.open"
              >
                {LEGACY_SENTENCE}
              </p>
            </section>
          ) : mode !== 'restricted' && showRows ? (
            <section className="ts-share-rows" aria-labelledby="ts-share-links">
              <h3 id="ts-share-links" className="ts-dialog-field-label">
                Links
              </h3>
              <ul className="ts-share-links pt-scroll" data-control="dialog.share.links">
                {links
                  .filter((link) => link.label === GENERAL_LINK_LABEL)
                  .map((link, index) =>
                    linkRow(link, 'general', index === 0 ? 'general' : link.id),
                  )}
                {LINK_ROWS.map((row) => {
                  const live = liveLinksFor(access.links, row.label)[0];
                  if (live !== undefined) return linkRow(live, row.id, row.id);
                  return (
                    <li
                      key={row.id}
                      className="ts-share-row is-link"
                      data-control={`dialog.share.${row.id}`}
                      data-minted={0}
                    >
                      <span className="ts-share-row-text">
                        <span className="ts-share-row-name">{row.label}</span>
                        <span className="ts-share-row-meta">{row.note}</span>
                      </span>
                      <span className="ts-share-row-acts">
                        <HoldButton
                          className="pt-ib is-text"
                          disabled={busy}
                          data-control={`dialog.share.${row.id}.copy`}
                          onClick={() => copyRow(row)}
                          {...tipProps({
                            name: DIALOGS.share.copyLink,
                            doc: `A link that opens the presentation as ${row.note.toLowerCase()}; it can be revoked here`,
                          })}
                        >
                          <span className="pt-lb">{DIALOGS.share.copyLink}</span>
                        </HoldButton>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {/* Switch to a link for a legacy deck, Stop sharing */}
          {legacy && canShare ? (
            <HoldButton
              className="pt-ib is-text ts-share-stop"
              disabled={busy}
              data-control="dialog.share.switchToLink"
              onClick={() =>
                write('share.setGeneralAccess', { mode: 'link', role: 'viewer' }, (result) =>
                  setLinkUrl((result as { url?: string }).url ?? null),
                )
              }
              {...tipProps({
                name: DIALOGS.share.switchToLink,
                doc: 'A link that can be revoked; the address alone stops opening the presentation',
              })}
            >
              <span className="pt-lb">{DIALOGS.share.switchToLink}</span>
            </HoldButton>
          ) : null}
          {mode !== 'restricted' && !legacy && canShare ? (
            <HoldButton
              className="pt-ib is-text ts-share-stop"
              disabled={busy}
              data-control="dialog.share.stop"
              onClick={() =>
                write('share.stop', {}, () => {
                  setLinkUrl(null);
                  pruneLinkUrls(input.deckId, []);
                })
              }
              {...tipProps({
                name: DIALOGS.share.stopSharing,
                doc: 'Restricted, with every link revoked',
              })}
            >
              <span className="pt-lb">{DIALOGS.share.stopSharing}</span>
            </HoldButton>
          ) : null}

          {/* the gear: owner only (6.5) */}
          {owner && may('settings') ? (
            <section className="ts-share-gear" aria-label="Settings">
              <button
                type="button"
                className="pt-ib is-text ts-share-gear-btn"
                aria-expanded={gear}
                data-control="dialog.share.gear"
                onClick={() => setGear((on) => !on)}
                {...tipProps({
                  name: 'Permissions',
                  doc: 'What editors, viewers and commenters may do',
                })}
              >
                <Icon name="adjustments" />
                <span className="pt-lb">Permissions</span>
              </button>
              {gear ? (
                <div className="ts-share-switches" data-control="dialog.share.permissions">
                  {(
                    [
                      ['editorsCanShare', DIALOGS.share.settings.editorsCanShare, true],
                      ['viewersCanDownload', DIALOGS.share.settings.viewersCanDownload, true],
                      [
                        'viewersCanSeeComments',
                        DIALOGS.share.settings.viewersCanSeeComments,
                        false,
                      ],
                      [
                        'showNamesToLinkVisitors',
                        DIALOGS.share.settings.showNamesToLinkVisitors,
                        false,
                      ],
                      ['allowHtmlBlocks', DIALOGS.share.settings.allowHtmlBlocks, false],
                    ] as const
                  ).map(([key, label, fallback]) => (
                    <DialogCheck
                      key={key}
                      label={label}
                      checked={access.settings?.[key] ?? fallback}
                      disabled={busy}
                      onChange={(on) => write('share.settings', { [key]: on })}
                      control={`dialog.share.settings.${key}`}
                      doc={
                        key === 'viewersCanDownload'
                          ? DIALOGS.share.settings.downloadNote
                          : undefined
                      }
                    />
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="ts-share-foot">
            {may('publish') ? (
              <button
                type="button"
                className="pt-ib is-text"
                data-control="dialog.share.publish"
                onClick={() => shell.openDialog('publish')}
                {...tipProps({
                  name: DIALOGS.share.publishToWeb,
                  doc: 'A player link and an embed code; Stop publishing lives there too',
                })}
              >
                <span className="pt-lb">{DIALOGS.share.publishToWeb}</span>
              </button>
            ) : null}
            <p className="ts-share-footer-sentence" data-control="dialog.share.footer">
              {DIALOGS.share.footer}
            </p>
            {authorize !== undefined ? (
              <p
                className="ts-share-footer-sentence ts-share-mode-sentence"
                data-control="dialog.share.authorize"
                data-mode={authorize}
              >
                {authorizeSentence(authorize)}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      <p className="ts-dialog-error-row" role="alert" data-control="dialog.share.error">
        {error ?? ''}
      </p>
    </Dialog>
  );
}

function RequestRow({
  request,
  busy,
  onRespond,
}: {
  request: AccessRequestView;
  busy: boolean;
  onRespond: (grant: EditorRole | null, notify: boolean) => void;
}) {
  const [notify, setNotify] = useState(true);
  const name = request.principal !== undefined ? nameOf(request.principal) : (request.email ?? '');
  const roleLabel = ROLES.find((each) => each.value === request.role)?.label ?? request.role;
  return (
    <li className="ts-share-request" data-control={`dialog.share.request.${request.id}`}>
      <span className="ts-share-request-who">
        {request.principal ? (
          <IdentityChip identity={request.principal} size={24} />
        ) : (
          <span className="ts-chip is-blank" />
        )}
        <span className="ts-share-row-name">{name}</span>
        <span className="ts-share-row-role">{roleLabel}</span>
      </span>
      {request.message !== undefined && request.message !== '' ? (
        <q className="ts-share-request-message">{request.message}</q>
      ) : (
        <span className="ts-share-request-message" />
      )}
      <span className="ts-share-request-acts">
        <label
          className="ts-share-request-notify"
          {...tipProps({ name: DIALOGS.share.notify, doc: 'Mail the answer to the requester' })}
        >
          <input
            type="checkbox"
            checked={notify}
            data-control={`dialog.share.request.${request.id}.notify`}
            onChange={(event) => setNotify(event.target.checked)}
          />
          <span>{DIALOGS.share.notify}</span>
        </label>
        <HoldButton
          className="pt-ib is-text"
          disabled={busy}
          data-control={`dialog.share.request.${request.id}.decline`}
          onClick={() => onRespond(null, notify)}
          {...tipProps({
            name: DIALOGS.share.decline,
            doc: 'No access; the requester is told when Notify is on',
          })}
        >
          <span className="pt-lb">{DIALOGS.share.decline}</span>
        </HoldButton>
        <HoldButton
          className="pt-ib is-solid"
          disabled={busy}
          data-control={`dialog.share.request.${request.id}.approve`}
          onClick={() => onRespond(request.role, notify)}
          {...tipProps({
            name: DIALOGS.share.approveAs(roleLabel),
            doc: 'Grants the role that was asked for',
          })}
        >
          <span className="pt-lb">{DIALOGS.share.approveAs(roleLabel)}</span>
        </HoldButton>
      </span>
    </li>
  );
}

/**
 * The word after a person's name on a Share row (docs/archive/rounds/PEOPLE.md 3.7, 3.10): the badge for a
 * signed in account, " · guest" for a typed name, nothing for a label.
 */
function PersonTrust({ identity }: { identity: IdentityView }) {
  if (trustMarkOf(identity) !== null) return <TrustMark identity={identity} />;
  const word = trustWordOf(identity);
  return word === null ? null : <span className="ts-share-row-trust"> · {word}</span>;
}

function GrantRow({
  grant,
  index,
  name,
  canShare,
  canTransfer,
  busy,
  expiring,
  onExpiring,
  onRole,
  onRemove,
  onExpiry,
  onTransfer,
}: {
  grant: AccessGrantView;
  /** the row's place in the list, for the email line's control id (docs/archive/rounds/PEOPLE.md 5.2) */
  index: number;
  /** the name the row shows: You for this browser (rank 4), else the person's name or address */
  name?: string;
  canShare: boolean;
  canTransfer: boolean;
  busy: boolean;
  expiring: boolean;
  onExpiring: (on: boolean) => void;
  onRole: (role: EditorRole) => void;
  onRemove: () => void;
  onExpiry: (at: string | null) => void;
  onTransfer: () => void;
}) {
  const status = grantStatus(grant);
  const identity: IdentityView | undefined = grant.principal;
  const key = whoKey(grant);
  const row = useRef<HTMLLIElement>(null);
  /* Remove access acts at once and offers Undo when the grant has an address to grant again
     (docs/REBUILD.md G7); a grant held by a principal alone has no way back, so it asks first
     (ConfirmDialog, the Glyphfield port, PLAN.md wave 1 item 6), drawn in the row inside the Share
     card so the card's focus trap counts it */
  const [removing, setRemoving] = useState(false);
  return (
    <li
      ref={row}
      className={cn('ts-share-row', status !== null && `is-${status}`)}
      data-control={`dialog.share.grant.${key}`}
      data-status={status ?? 'active'}
    >
      {identity ? (
        <IdentityChip identity={identity} size={24} />
      ) : (
        <span className="ts-chip is-blank" />
      )}
      {/* the name, the badge or the guest word after it, and for a sharer the address as an 11 px
          line under the name in place of the title attribute it was (docs/archive/rounds/PEOPLE.md 3.10) */}
      <span className="ts-share-row-who">
        <span className="ts-share-row-name">
          {name ?? who(grant)}
          {identity ? <PersonTrust identity={identity} /> : null}
        </span>
        {canShare && grant.email !== undefined && (name ?? who(grant)) !== grant.email ? (
          <span className="ts-share-row-email" data-control={`dialog.share.row.${index}.email`}>
            {grant.email}
          </span>
        ) : null}
      </span>
      <span className="ts-share-row-chip">
        {status === 'pending'
          ? DIALOGS.share.pending
          : status === 'expired'
            ? DIALOGS.share.expired
            : ''}
      </span>
      {canShare ? (
        <Select<EditorRole | 'transfer' | 'expiry' | 'remove'>
          className="ts-share-role"
          /* the person's role stays the field's value while the expiry field beside it is open:
             Add expiration is an action, and a screen reader read it as the role (the keyboard
             verifier's final pass 1 on the dropdown round, finding 4) */
          value={grant.role}
          options={[
            { options: ROLES },
            /* the row's three actions in a group of their own after a divider (DROPDOWNS.md 3.9),
               never the field's value, so the field is not sized over their words */
            {
              actions: true,
              options: [
                ...(canTransfer && identity?.kind === 'account'
                  ? [{ value: 'transfer' as const, label: DIALOGS.share.transferOwnership }]
                  : []),
                { value: 'expiry' as const, label: DIALOGS.share.addExpiration },
                { value: 'remove' as const, label: DIALOGS.share.removeAccess },
              ],
            },
          ]}
          disabled={busy}
          label={`Role of ${who(grant)}`}
          control={`dialog.share.grant.${key}.role`}
          onChange={(value) => {
            if (value === 'transfer') onTransfer();
            else if (value === 'expiry') onExpiring(true);
            else if (value === 'remove') {
              if (grant.email !== undefined) onRemove();
              else setRemoving(true);
            } else onRole(value);
          }}
          tip={{
            name: 'Role',
            doc: 'Viewer, Commenter, Editor; Transfer ownership, Add expiration, Remove access',
          }}
        />
      ) : (
        <span className="ts-share-row-role">
          {ROLES.find((each) => each.value === grant.role)?.label ?? grant.role}
        </span>
      )}
      {expiring ? (
        <Select
          className="ts-share-expiry"
          autoFocus
          value=""
          placeholder={DIALOGS.share.addExpiration}
          options={EXPIRY_DAYS.map((each) => ({ value: each.id, label: each.label }))}
          label={DIALOGS.share.addExpiration}
          control={`dialog.share.grant.${key}.expiry`}
          onChange={(id) => {
            const chosen = EXPIRY_DAYS.find((each) => each.id === id);
            /* the field leaves with its choice: the focus goes back to the person's role field
               first, while that field still takes it, and the role field keeps it through the
               write (Select.tsx), so it never falls to the page body, where the editor's keys
               acted on the slide behind the dialog (the keyboard verifier's pass 1, finding 1) */
            row.current
              ?.querySelector<HTMLElement>(
                `[data-control="dialog.share.grant.${key}.role"][role="combobox"]`,
              )
              ?.focus({ preventScroll: true });
            onExpiring(false);
            if (chosen === undefined) return;
            onExpiry(chosen.days === null ? null : expiryDate(chosen.days));
          }}
          tip={{ name: DIALOGS.share.addExpiration, doc: 'Up to one year' }}
          onBlur={() => onExpiring(false)}
        />
      ) : null}
      {removing ? (
        <ConfirmDialog
          title={DIALOGS.share.removeConfirm.title(who(grant))}
          sentence={`${DIALOGS.share.removeNote}.`}
          confirmLabel={DIALOGS.share.removeConfirm.ok}
          confirmDoc="Takes this person's access to the presentation away"
          control={`dialog.share.grant.${key}.remove`}
          busy={busy}
          onConfirm={onRemove}
          onClose={() => setRemoving(false)}
        />
      ) : null}
    </li>
  );
}
