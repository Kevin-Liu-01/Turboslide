/**
 * The strings of the default view (SPEC 12, Google Slides parity round). Every builder reads the
 * shared wording from here so the tests can read it too: the stub formula for a control that is
 * present in Google's position but not built yet, the title row words, the prompts, the
 * snackbars, the dialog and panel names, and the engineering words that never reach the default
 * view (R07 "Naming", SPEC 12 first bullet). Labels are Google's words in sentence case; Title
 * Case appears only where Google's own label is Title Case. Relative imports in this folder carry
 * the `.ts` extension so the parity audit script can load the model under Node.
 */
import { AUTH_WORDS } from '../auth/auth-words.ts';
import { HOME, TITLE_ROW } from './page-words.ts';

// the title row's and the home page's words live in ./page-words.ts (hardening HR-PC#2): the page
// titles of the route files read them there without the rest of this file, which every route
// would otherwise load
export { HOME, TITLE_ROW };

/** The first sentence of every stub tooltip (SPEC "How to read this specification", Later). */
export const STUB_PREFIX = 'Not available in Turboslide yet';

/**
 * The tooltip sentence of a Later item: the prefix, then one clause saying what would make it
 * available. `reason` is the clause without a trailing period.
 */
export function stubClause(reason: string): string {
  return `${STUB_PREFIX}. ${reason}`;
}

/** The toolbar form of the stub (SPEC 3.1 rows 13 and 17): the label, a middle dot, the sentence. */
export function stubTooltip(label: string, reason: string): string {
  return `${label} · ${stubClause(reason)}`;
}

/** Names as a sentence lists them: `a`, `a and b`, `a, b and c`. */
export function andList(names: readonly string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * The refusals of round three (SPEC-3 6.8, 0.47), verbatim, and the two words of the persisted
 * queue notice. The e2e fixtures of share.spec.ts, comments.spec.ts and accounts.spec.ts read them
 * from here. No sentence names a role the person lacks, an internal noun, or whether another deck
 * or account exists.
 */
export const REFUSALS = {
  nameTaken: 'That name is already in use in this presentation',
  nameReserved: 'That name is reserved',
  /* the shape rule of 0.19 (identity's NAME_REFUSALS.invalid; build-3/b3.md request 5) */
  nameInvalid: 'Use 1 to 40 letters or digits from one writing system',
  viewOnly: 'You can view this presentation',
  requestEditAccess: 'Request edit access',
  notAvailable: 'This presentation is not available to you, or does not exist.',
  requested: 'If this presentation exists, its owner has been asked.',
  tooManyChanges: 'Too many changes at once. Try again in a minute',
  exportLimit: "You have reached today's export limit",
  leaveAnyway: 'Changes are still saving. Leave anyway?',
  unsavedChanges: (count: number) =>
    `${count} unsaved change${count === 1 ? '' : 's'} from this browser`,
  /* a queue older than 24 hours, offered as text (hardening HR-RC#5c): "Unsaved changes from Oct 7" */
  unsavedChangesFrom: (savedAt: string) =>
    `Unsaved changes from ${new Date(savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
  apply: 'Apply',
  discard: 'Discard',
  copyText: 'Copy Text',
  alreadyChanged: (name: string) => `${name} changed it after you, so there is nothing to undo`,
  inviteFromShare: 'Invite them from Share',
  tooManyEditors: 'This presentation has too many editors right now',
  noLongerPublished: 'This presentation is no longer published',
  notSignedInOwner:
    'You are not signed in. To open this presentation from another browser, sign in or copy an edit link',
  signInToUpload: 'Sign in to upload a picture',
} as const;

/**
 * The words of an editor whose presentation lives in the browser tab alone (the landing's live
 * editor, docs/SITE.md D10, C.7): the save cell's phrase and its sentence, and the one sentence a
 * feature that needs the server answers, with the snackbar's button.
 */
export const TAB_ONLY = {
  words: 'In this tab only',
  doc: 'Changes stay in this browser tab and are gone when it closes',
  /* one line of the snackbar (its 560 px, ellipsis past it), the button beside it says the rest */
  sentence: 'This presentation lives only in this tab.',
  action: 'New Presentation',
} as const;

/**
 * The presence surfaces (SPEC-3 4.2 to 4.9, 15): the roster, the chips, the flags, the Following
 * plate and the announcements. Names are text everywhere (7.2); the trust word beside a typed
 * name is "guest" (15, Kevin's list keeps "visitor" as the alternative).
 */
export const PRESENCE = {
  collaborators: 'Collaborators',
  follow: 'Follow',
  following: (name: string) => `Following ${name}`,
  /* the 240 by 24 plate at the stage's top centre (4.4) */
  followingPlate: (name: string) => `Following ${name} · Stop`,
  stop: 'Stop',
  goToSlide: (n: number) => `Go to slide ${n}`,
  slide: (n: number) => `slide ${n}`,
  /* the chip's tooltip: "Maya · guest · slide 12"; a label carries no trust word */
  chipTip: (name: string, trust: string | null, slide: number | null) =>
    [name, trust, slide === null ? null : `slide ${slide}`]
      .filter((part) => part !== null)
      .join(' · '),
  you: '(you)',
  /* the roster's one line while nobody else is present: the More key under 720 px opens the
     roster whatever the count, and the own row is parked (docs/FOCUS.md 3.2) */
  alone: 'Nobody else has it open',
  /* Round 1 (docs/NEXT.md 4.1.3 item 21; audit-clutter 119): the own chip's tooltip name and the
     roster's own row read this word alone once presence/PresenceSlot.tsx and RosterMenu.tsx draw
     it (round1/build/b3a.md request 3) */
  youName: 'You',
  guest: 'guest',
  /* the accessible word after a signed in account's name, beside the 14 px check badge
     (docs/archive/rounds/PEOPLE.md 2.2 default 3, 3.7): "Ada Lovelace, signed in" */
  signedIn: 'signed in',
  byLink: 'by link',
  /* the role word a link visitor sees instead of a name (0.12); the server writes the same four
     into a verified person's roster entry for such a reader (room.ts rosterEntryForReader) */
  theOwner: 'The owner',
  anEditor: 'An editor',
  aCommenter: 'A commenter',
  aViewer: 'A viewer',
  roleWord: { owner: 'owner', editor: 'editor', commenter: 'commenter', viewer: 'viewer' },
  presenting: (n: number) => `Presenting slide ${n}`,
  more: (n: number) => `+${n}`,
  joinChat: 'Join chat',
  /* the aria-live region of 4.9, one sentence per 5 s per person */
  joined: (name: string) => `${name} joined`,
  left: (name: string) => `${name} left`,
  editing: (name: string, n: number) => `${name} is editing slide ${n}`,
  showMyPointer: 'Show my pointer',
  showingMyPointer: 'Showing my pointer',
  showCollaboratorPointers: 'Show collaborator pointers',
  /* the two View > Live pointers rows' doc sentences (the realtime round, docs/REALTIME.md 2 row
     realtime.pointer.second-browser; Google's rule, audit-people.md section 2: an editor shows
     their pointer, every access level sees the pointers) */
  showMyPointerDoc: 'Others see where your pointer is on the slide, with your name; editors only',
  showCollaboratorPointersDoc:
    'The pointers of the people in this presentation, with their names, up to twenty',
  /* the word on a flag while that person moves or resizes a block (docs/REALTIME.md 3.5, row
     realtime.block.drag-live): "Maya · moving" on the ghost box the drag draws */
  moving: 'moving',
  movingFlag: (first: string) => `${first} · moving`,
  movingLabel: (name: string) => `${name}, moving`,
  announcements: 'Turn on collaborator announcements',
} as const;

/** The comment card, the markers and the Comments panel (SPEC-3 5.3, 15; Google's words). */
export const COMMENTS = {
  panel: 'Comments',
  forYou: 'For you',
  all: 'All',
  open: 'Open',
  resolved: 'Resolved',
  search: 'Search all comments',
  slideOrder: 'Slide order',
  placeholder: 'Comment or add others with @',
  replyPlaceholder: 'Reply or add others with @',
  comment: 'Comment',
  reply: 'Reply',
  resolve: 'Resolve',
  reopen: 'Re-open',
  edit: 'Edit',
  delete: 'Delete',
  getLink: 'Get link to this comment',
  addReaction: 'Add emoji reaction',
  assignTo: (name: string) => `Assign to ${name}`,
  reassign: 'Reassign',
  done: 'Done',
  more: 'More',
  cancel: 'Cancel',
  deleted: 'Comment deleted',
  undo: 'Undo',
  linkCopied: 'Link copied',
  showAll: 'Show all comments',
  expand: 'Expand comments',
  minimize: 'Minimize comments',
  hide: 'Hide comments',
  /* an orphaned thread (5.1): listed under its slide with the quoted text */
  removedObject: 'On an object that is no longer on the slide',
  /* the count chip's accessible name (15): the number with its noun, never a bare digit */
  count: (n: number) => (n === 1 ? '1 comment' : `${n} comments`),
  empty: 'No comments yet',
  emptyForYou: 'Nothing for you yet',
  /* a viewer reading a thread under the owner's switch (0.11): every write control is absent */
  readOnly: 'You can read this thread',
} as const;

/** The Notifications panel and the inbox plate (SPEC-3 5.5, 15; Turboslide's own, the levels Google's). */
export const INBOX = {
  panel: 'Notifications',
  markAllRead: 'Mark all read',
  settings: 'Notification settings',
  levels: { all: 'All comments', forYou: 'Comments for you', none: 'None' },
  emailToo: 'Email me too',
  activityForCommenters: 'Commenters can see the activity',
  replied: (name: string, n: number) => `${name} replied on slide ${n}`,
  mentioned: (name: string, n: number) => `${name} mentioned you on slide ${n}`,
  assigned: (name: string, n: number) => `${name} assigned you a comment on slide ${n}`,
  resolved: (name: string, n: number) => `${name} resolved your comment on slide ${n}`,
  reopened: (name: string, n: number) => `${name} re-opened your comment on slide ${n}`,
  reacted: (name: string, n: number) => `${name} reacted to your comment on slide ${n}`,
  commented: (name: string, n: number) => `${name} commented on slide ${n}`,
  accessRequest: (who: string) => `${who} asked for access`,
  granted: (name: string) => `${name} gave you access`,
  versionNamed: (name: string, version: string) => `${name} named a version ${version}`,
  empty: 'Nothing new',
} as const;

/** The Activity panel (SPEC-3 5.7, 15). */
export const ACTIVITY = {
  panel: 'Activity',
  viewers: 'Viewers',
  edits: 'Edits',
  comments: 'Comments',
  sharing: 'Sharing',
  empty: 'No activity yet',
} as const;

/**
 * The own chip's menu, the name prompt, the sign in dialog, the profile and the avatar builder
 * (SPEC-3 7.2 to 7.6, 15). The avatar tab "Glyph" is the spec's word (0.22, 7.6) and the one
 * place the round two engineering word is a label; the default view words test exempts that key
 * and the build notes record it for Kevin.
 */
export const ACCOUNT = {
  account: 'Account',
  signedInAs: (email: string) => `Signed in as ${email}`,
  notSignedIn: 'Not signed in',
  changeName: 'Change name',
  changeAvatar: 'Change avatar',
  signIn: 'Sign in',
  signOut: 'Sign out',
  forget: 'Forget this browser',
  forgetConfirm:
    'This clears your name, avatar and unsaved changes from this browser. Earlier edits keep the old name.',
  /* the confirming button, Title Case as every button is (docs/POLISH-2.md 4.5) */
  forgetButton: 'Forget This Browser',
  /* the row opens the Profile dialog, so it reads Profile (docs/POLISH-2.md 4.3; research-auth S8) */
  sessions: 'Profile',
  namePrompt: {
    title: 'How should others see you?',
    name: 'Name',
    continue: 'Continue',
    /* the bar's button, Title Case as the title row's Sign In (design round request 7) */
    signIn: 'Sign In',
  },
  /* the sign in window's words are the auth plate's (packages/chrome/src/auth/auth-words.ts,
     docs/POLISH-2.md 4.5); the readers of this table name them here */
  signInDialog: {
    title: AUTH_WORDS.windowTitle,
    email: AUTH_WORDS.email,
    continue: AUTH_WORDS.continue,
    code: AUTH_WORDS.sent.code,
    verify: AUTH_WORDS.sent.verify,
    github: AUTH_WORDS.github,
    google: AUTH_WORDS.google,
    another: AUTH_WORDS.sent.another,
  },
  profile: {
    title: 'Profile',
    name: 'Name',
    email: 'Email',
    trust: {
      label: 'Others see a label for you',
      guest: 'Others see the name you typed',
      verified: (email: string) => `Signed in as ${email}, verified`,
    },
    sessions: 'Sessions',
    thisBrowser: 'This browser',
    signOut: 'Sign out',
    signOutEverywhereElse: 'Sign out everywhere else',
    /** beside Sign out everywhere else: how soon another device stops (HR-SA#7, AUTH-6) */
    signedOutWithinMinute: 'Other devices sign out within a minute',
    keys: 'API keys',
    keyShownOnce: 'You see a key only once. Copy it now',
    revoke: 'Revoke',
    deleteAccount: 'Delete account',
    deleteRefused: 'Other people hold access to presentations you own. Transfer them first',
    /* the confirm of Delete account (ConfirmDialog, the Glyphfield port, PLAN.md wave 1 item 6) */
    deleteAccountConfirm: {
      title: 'Delete your account?',
      sentence: (who: string) =>
        `This deletes your sessions, avatar and notifications as ${who}. Your edits stay in the presentations.`,
      ok: 'Delete Account',
    },
  },
  avatar: {
    title: 'Change avatar',
    tabs: ['Initials', 'Glyph', 'Dither', 'Picture'],
    another: 'Another',
    initials: 'Initials',
    upload: 'Upload a picture',
    crop: 'Drag to crop',
    apply: 'Apply',
    /* the Picture panel's sentences (docs/archive/rounds/PEOPLE.md 4.1, 4.5; build/b3.md R8 names the keys):
       the guard on the original file before it is decoded, the sentence under the control at all
       times, the refusal when the browser's 256 px WebP is still over the request cap, the
       privacy sentence and the cache sentence under it (one thought per sentence), the refusal for
       a file the browser cannot decode, and the formats */
    original: 'Pictures up to 25 MB',
    sizes: 'Cropped to a square and sent at 256 px, under 512 KB. JPEG, PNG, WebP or GIF',
    overCap: 'The resized picture is over 512 KB. Choose another picture',
    privacy:
      'Your picture shows on every presentation you open while signed in, to people invited by email. People who arrive by a link see a role initial instead',
    cache:
      'A replaced or removed picture can stay readable at its old address for up to a year in caches',
    unreadable: 'Turboslide can’t read that picture. Choose another picture',
    formats: 'JPEG, PNG, WebP or GIF',
  },
} as const;

/** The You need access page (SPEC-3 6.5, 6.8, 15). */
export const ACCESS_PAGE = {
  title: 'You need access',
  sentence: REFUSALS.notAvailable,
  role: 'Access',
  message: 'Message',
  email: 'Email',
  requestAccess: 'Request access',
  asked: REFUSALS.requested,
} as const;

/**
 * The dither surfaces (SPEC-3 10.6, 10.7, 15): B5 draws the Format options section and the
 * Background dialog rows and reads the words here; the Turboslide additions carry
 * `turboslide: true` where they are rows.
 */
export const DITHER = {
  dither: 'Dither',
  help: 'The deck’s two tone screen over the picture; change it under Format options',
  preset: 'Preset',
  neutral: 'Neutral',
  photograph: 'Photograph',
  pattern: 'Pattern',
  tone: 'Tone',
  cell: 'Cell',
  strength: 'Strength',
  inkPoint: 'Ink point',
  paperPoint: 'Paper point',
  midtones: 'Midtones',
  lightTheme: 'Light theme',
  thicken: 'Thicken',
  advanced: 'Advanced',
  reset: 'Reset',
  material: 'Material',
  choose: 'Choose',
  place: 'Place',
  play: 'Play',
  formatOptions: 'Format options',
  lit: (percent: string) => `Lit ${percent} percent`,
  notMeasured: 'Not measured',
  uploading: (mb: string) => `Uploading ${mb} MB`,
} as const;

/**
 * Sentences that reach an agent, the CLI or the deployment admin and never the default view (the
 * refusal of SPEC-3 10.1 on a picture without a continuous source, the standalone build's answer,
 * the roster's word for an agent session of 15). They carry the engineering nouns the default
 * view words list forbids, and the default view words test names this block as its one exemption
 * beside the Agent access dialog.
 */
export const AGENT_SENTENCES = {
  materializeFirst: 'materialize first',
  noContinuousSource:
    'the asset has no continuous source (sourceFile); the committed twins are already dithered',
  /* the trust word of an agent chip in the roster and on its flag (SPEC-3 4.7, 15) */
  agentTrust: (runId: string) => `Agent · ${runId}`,
} as const;

/** The canvas and notes prompts (SPEC 12 "Prompts", 5.4). */
export const PROMPTS = {
  title: 'Click to add title',
  subtitle: 'Click to add subtitle',
  text: 'Click to add text',
  number: 'Click to add a number',
  caption: 'Add a caption',
  picture: 'Click to add a picture',
  notes: 'Click to add speaker notes',
} as const;

/** The snackbar sentences (SPEC 12 "Snackbars", 11.3). The action word follows a middle dot. */
export const SNACKBARS = {
  slideDeleted: 'Slide deleted',
  slidesDeleted: (count: number) => `Deleted ${count} slides`,
  movedToTrash: 'Moved to trash',
  appliedLayout: (layout: string, count: number, things: string) =>
    `Applied ${layout}. ${count} ${things} did not fit this layout`,
  rowAdded: 'Row added',
  linkCopied: 'Link copied',
  autosaved: 'Turboslide saves every change as you make it',
  reapplied: 'Someone else changed this slide. Turboslide applied your change to their version',
  skipped: (count: number) => `Skipped ${count} slides`,
  retiredLetter: (letter: string, item: string, menu: string) =>
    `${letter} now ${item} from the ${menu} menu`,
  undo: 'Undo',
  pdfUnavailable: 'This studio can’t make a PDF yet. Use Print, then Save as PDF',
  audienceTools: 'Turboslide has no audience tools',
  /* an Insert row on a slide whose layout has no place for blocks (a Title slide, a Statement) */
  needsBody: (what: string) =>
    `${what} needs a layout with a body. Apply Title and body or Blank first`,
  /* Upload from computer while the editor has no file picker to open */
  noFilePicker: 'Open a slide in Editing mode to add a picture',
} as const;

/** The dialog titles and their control words (SPEC 12 "Dialogs"). */
export const DIALOGS = {
  /** the dismissive button a dialog adds (Dialog.tsx `cancel`) and every confirm's (ConfirmDialog.tsx) */
  cancel: { label: 'Cancel', doc: 'Closes the dialog without a change' },
  makeCopy: {
    title: 'Make a copy',
    name: 'Name',
    removeNotes: 'Remove speaker notes',
    /* SPEC-3 5.3: under Remove speaker notes, unticked (Google's default) */
    copyComments: 'Copy comments',
    ok: 'Make a copy',
    cancel: 'Cancel',
  },
  importSlides: {
    title: 'Import slides',
    presentations: 'Presentations',
    upload: 'Upload',
    all: 'All',
    none: 'None',
    back: 'Back',
    ok: 'Import slides',
    /* one theme per deck (docs/DESIGN.md question 18): the copies draw this presentation's theme */
    theme: 'The copies take this presentation’s theme',
  },
  download: {
    title: 'Download',
    /* the two PowerPoint modes in a seller's words (docs/archive/rounds/POLISH.md 2.6 item 73; audit-chrome item
       36: "Perfect" named nothing a seller can picture): every slide as a picture, or editable text.
       The one name of each mode wherever a person reads it: the tiles, the dialog's file type row
       (dialogs/Download.tsx DOWNLOAD_TYPES), File > Download's row (model.ts) and the landing's
       export band (apps/studio/src/components/home/copy.ts EXPORT.labels, pinned by copy.test.ts) */
    perfect: 'Pictures',
    editable: 'Editable text',
    includeNotes: 'Include speaker notes',
    includeSkipped: 'Include skipped slides',
    more: 'More options',
    ok: 'Download',
    details: 'Details',
  },
  share: {
    title: (name: string) => `Share ${name}`,
    /* the round one rows; the dialog rebuilt in round three (SPEC-3 6.5) retires them on day 4 */
    viewLink: 'View link',
    presentLink: 'Present link',
    editLink: 'Edit link',
    copyLink: 'Copy Link',
    anyoneCanEdit: 'Anyone with this link can edit',
    noAccounts: 'Turboslide has no accounts yet. Anyone who has a link can open it',
    stripped: 'View and present links leave out skipped slides and speaker notes',
    done: 'Done',
    /* SPEC-3 6.5, 15: Google's two halves in Turboslide's words */
    addPeople: 'Add people by email',
    notifyPeople: 'Notify people',
    message: 'Message',
    send: 'Send',
    roles: { viewer: 'Viewer', commenter: 'Commenter', editor: 'Editor', owner: 'Owner' },
    transferOwnership: 'Transfer ownership',
    addExpiration: 'Add expiration',
    removeAccess: 'Remove access',
    removeNote: 'Anyone who could open the presentation may already hold a copy',
    /* Remove access acts at once and offers Undo (docs/REBUILD.md G7); a grant with no address
       to grant again keeps the confirm (ConfirmDialog, the Glyphfield port, PLAN.md wave 1 item 6) */
    removed: (who: string) => `${who} no longer has access`,
    removeConfirm: {
      title: (who: string) => `Remove access for ${who}?`,
      ok: 'Remove Access',
    },
    pending: 'Pending',
    expired: 'Expired',
    pendingOwnership: 'Pending ownership',
    generalAccess: 'General access',
    restricted: 'Restricted',
    restrictedDoc: 'Only people with access can open it',
    anyoneWithLink: 'Anyone with the link',
    legacy: 'Anyone with the address can view (legacy)',
    switchToLink: 'Switch to a link',
    links: { label: 'Label', role: 'Role', created: 'Created', expires: 'Expires' },
    rotate: 'Rotate',
    revoke: 'Revoke',
    stopSharing: 'Stop sharing',
    review: 'Review',
    noPendingRequests: 'No pending requests',
    approveAs: (role: string) => `Approve as ${role}`,
    decline: 'Decline',
    notify: 'Notify',
    settings: {
      editorsCanShare: 'Editors can change permissions and share',
      viewersCanDownload: 'Viewers and commenters can download, print and copy',
      viewersCanSeeComments: 'Viewers can see comments',
      showNamesToLinkVisitors: 'Show names to people with the link',
      allowHtmlBlocks: 'Allow embedded HTML blocks in this shared presentation',
      downloadNote: 'Turboslide can’t stop a screenshot or the browser’s own print command',
    },
    footer:
      'Speaker notes never travel with a view or comment link, and skipped slides never travel with a view link',
    publishToWeb: 'Publish to the web',
    claim: 'This presentation has no owner yet. Claim it to decide who can open and edit it.',
    claimButton: 'Claim',
    expiry: {
      none: 'No expiry',
      days7: '7 days',
      days30: '30 days',
      days90: '90 days',
      date: 'A date',
    },
    emailCollaborators: 'Email collaborators',
  },
  publish: {
    title: 'Publish to the web',
    link: 'Link',
    embed: 'Embed',
    small: 'Small',
    medium: 'Medium',
    large: 'Large',
    custom: 'Custom',
    reachable: 'Every Turboslide presentation is reachable by anyone who has its link',
    /* SPEC-3 6.4, 15 */
    published:
      'Anyone with the published link sees the current version. Each edit publishes as you make it',
    publish: 'Publish',
    stopPublishing: 'Stop publishing',
    notPublished: 'This presentation is not published',
  },
  deleteForever: {
    title: (name: string) => `Delete ${name} forever? This cannot be undone`,
    ok: 'Delete Forever',
  },
  findReplace: {
    title: 'Find and replace',
    find: 'Find',
    replaceWith: 'Replace with',
    matchCase: 'Match case',
    prev: 'Prev',
    next: 'Next',
    replace: 'Replace',
    replaceAll: 'Replace all',
  },
  /* Slide > Playback (the shader design 3.1): the deck's and the slides' play or hold */
  playback: {
    title: 'Playback',
    play: 'Play in the show',
    hold: 'Hold the still',
    note: 'A viewer with Reduce motion or Play animated patterns Off sees the still.',
    apply: 'Apply',
    applyToSelected: 'Apply to selected',
  },
  slideNumbers: {
    title: 'Slide numbers',
    on: 'On',
    off: 'Off',
    skipTitles: 'Skip title slides',
    apply: 'Apply',
    /* one slide's number on or off whatever the deck says (SPEC 7.2.4; return/build/b5.md request 7) */
    applyToSelected: 'Apply to selected',
  },
  details: {
    title: 'Details',
    name: 'Title',
    slides: 'Slides',
    sections: 'Sections',
    created: 'Created',
    lastEdit: 'Last edit',
  },
  open: {
    title: 'Open',
    search: 'Search presentations',
    presentations: 'Presentations',
    upload: 'Upload',
    ok: 'Open',
  },
  nameVersion: { title: 'Name current version', name: 'Name', ok: 'Save' },
  agentAccess: {
    title: 'Agent access',
    mcp: 'MCP address',
    api: 'API address',
    push: 'Push',
    pull: 'Pull',
    copy: 'Copy',
    token: 'Agents need a token, which this dialog never shows',
  },
  help: { title: 'Help' },
  keyboardShortcuts: { title: 'Keyboard shortcuts', search: 'Search shortcuts' },
  imageByUrl: { title: 'Image by URL' },
  fromThisPresentation: { title: 'Pictures in this presentation' },
  /* the Insert pickers (SPEC 2.4): the Icon row of the theme; Insert > Table is the hover grid
     inside the menu (PICKERS.tableGrid, SPEC-2 0.26); Insert > Shader's gallery reads SHADER_GALLERY
     (the features round, ship two, docs/archive/rounds/FEATURES.md 5.4) */
  insertIcon: {
    title: 'Icon',
    lead: 'One of the theme’s symbols; the tone is set in Format options',
  },
  /* round two (SPEC-2 section 10): the dialogs of Custom spacing, Background and Special characters */
  customSpacing: {
    title: 'Custom spacing',
    lineSpacing: 'Line spacing',
    paragraphSpacing: 'Paragraph spacing',
    before: 'Before (px)',
    after: 'After (px)',
    apply: 'Apply',
    cancel: 'Cancel',
  },
  background: {
    title: 'Background',
    color: 'Color',
    image: 'Image',
    choose: 'Choose',
    /* the dialog's buttons are Title Case, as every button is (DECK-GRAMMAR 22; design round pass 2
       finding 6) */
    resetToTheme: 'Reset to Theme',
    addToTheme: 'Add to Theme',
    done: 'Done',
  },
  specialCharacters: {
    title: 'Insert special characters',
    search: 'Search by name',
    recent: 'Recent',
    categories: ['Arrows', 'Punctuation', 'Currency', 'Math', 'Symbols', 'Emoji'],
    inserted: (name: string) => `Inserted ${name}`,
    empty: 'No character matches that name',
  },
  /* Slide > Transition (HTML-SLIDES-DESIGN 2.5): built like Slide numbers and Playback */
  transition: {
    title: 'Transition',
    transition: 'Transition',
    duration: 'Duration in seconds',
    from: 'From',
    apply: 'Apply to all',
    applyToSelected: 'Apply to selected',
    durationRange: 'Use a duration from 0 to 3 seconds',
  },
} as const;

/**
 * The words of the slide clock's names (HTML-SLIDES-DESIGN 2.2): the presets, the starts, the
 * roles, the directions and the transitions as a person reads them. The Animate panel and the
 * Transition dialog read them; the names themselves are the schema's (`motion-core.ts`).
 */
export const MOTION = {
  roles: { enter: 'Entrance', emphasis: 'Emphasis', exit: 'Exit' },
  starts: {
    click: { label: 'On click', doc: 'Waits for the next click or key in the show' },
    with: { label: 'With previous', doc: 'Starts with the effect before it' },
    after: { label: 'After previous', doc: 'Starts when the effect before it ends' },
  },
  presets: {
    fade: 'Fade',
    'rise-in': 'Rise in',
    'slide-in': 'Slide in',
    'pop-in': 'Pop in',
    wipe: 'Wipe',
    draw: 'Draw',
    'push-in': 'Push in',
    float: 'Float',
    pulse: 'Pulse',
    'type-on': 'Type on',
    'word-rise': 'Word rise',
    'line-reveal': 'Line reveal',
    'glyph-stagger': 'Letter stagger',
    'tracking-in': 'Tracking in',
  },
  /* an effect an agent wrote with keyframes or a path has no preset to pick */
  keyframes: 'Keyframes',
  path: 'Motion path',
  directions: { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' },
  transitions: {
    none: { label: 'None', doc: 'Cuts to the slide' },
    crossfade: { label: 'Crossfade', doc: 'The slide fades in' },
    'slide-fade': {
      label: 'Slide and fade',
      doc: 'The slide slides in from a side as it fades in',
    },
    'rise-fade': { label: 'Rise and fade', doc: 'The slide rises as it fades in' },
    'scale-fade': { label: 'Scale and fade', doc: 'The slide grows to full size as it fades in' },
    'zoom-through': { label: 'Zoom through', doc: 'The slide shrinks to full size as it fades in' },
    'blur-swipe': { label: 'Blur swipe', doc: 'The slide comes in from a side out of a blur' },
    'flip-fade': { label: 'Flip and fade', doc: 'The slide turns to face you as it fades in' },
    'spring-pop': { label: 'Spring pop', doc: 'The slide pops to full size as it fades in' },
    'rotate-fade': { label: 'Rotate and fade', doc: 'The slide turns upright as it fades in' },
    'drift-fade': { label: 'Drift and fade', doc: 'The slide drifts into place as it fades in' },
  },
  /* absent: the show's quick fade and rise */
  standard: { label: 'Standard', doc: 'The show’s quick fade and rise' },
  /** The step an effect plays in, as the panel heads it. */
  step: (step: number) => (step === 0 ? 'When the slide opens' : `Click ${step}`),
} as const;

/** The in-menu pickers (SPEC-2 4.1, 6): the Insert > Table hover grid and the preset grids. */
export const PICKERS = {
  tableGrid: {
    grid: 'Table size',
    doc: 'Point at the size and click it; the arrow keys move the highlight',
    /* Google's caption: "4 x 3" with a plain x; past the rows the slide holds at the insert's
       size the caption says how many fit (docs/archive/rounds/POLISH.md 2.2 item 6; polish/build/b2.md R9) */
    size: (columns: number, rows: number, fit?: number) =>
      fit !== undefined && rows > fit
        ? `${columns} x ${rows}, ${fit} rows fit the slide`
        : `${columns} x ${rows}`,
    cell: (columns: number, rows: number) =>
      `${columns} column${columns === 1 ? '' : 's'} by ${rows} row${rows === 1 ? '' : 's'}`,
  },
  bullets: {
    title: 'Bulleted list',
    grid: 'Bullet styles',
    doc: 'Nine bullet styles; the arrows move, Enter picks',
  },
  numbering: {
    title: 'Numbered list',
    grid: 'Numbering styles',
    doc: 'Six numbering styles; the arrows move, Enter picks',
  },
  shapes: {
    grid: 'Shapes',
    doc: 'The arrows move, Enter picks; Esc closes',
    categories: ['Shapes', 'Arrows', 'Callouts', 'Equation'],
  },
  lineEnds: { grid: 'Line decorations', doc: 'None, an arrow, a circle, a square or a diamond' },
  dashes: { list: 'Dashes', doc: 'Solid, dot, dash, dash dot, long dash or long dash dot' },
  colors: {
    plate: 'Colors',
    none: 'None',
    custom: 'Custom',
    hex: 'Six hex digits; Enter applies',
    /* the free colour field under the swatches (the Glyphfield port, wave 2 item 6): the parts
       change a draft and Apply or Enter writes it once; the button labels are Title Case */
    area: 'Saturation and brightness',
    areaDoc: 'Drag, or press the arrow keys; Shift moves ten times as far; Enter applies',
    hue: 'Hue',
    hueDoc: 'Drag, or press the arrow keys; Shift moves 10 degrees; Enter applies',
    oklch: 'OKLCH',
    oklchDoc: 'Lightness, chroma and hue, as 63% 0.258 29; Enter applies',
    pickScreen: 'Pick Screen Color',
    pickScreenDoc: 'Takes the color of any point on the screen; Escape cancels',
    apply: 'Apply',
    applyDoc: 'Uses the color the field shows',
    /* the area's spoken value */
    areaValue: (saturation: number, brightness: number) =>
      `Saturation ${saturation}%, brightness ${brightness}%`,
  },
  weights: { list: 'Weights', none: 'None', px: (weight: number) => `${weight} px` },
} as const;

/**
 * The canvas chips, readouts and bars of round two (SPEC-2 section 10, 0.86). The click model of
 * the focus round (docs/gslides-parity/focus/AMENDMENTS.md A1) adds the chip's sentence for a
 * selected text object: one click selects and shows the ring, the handles and the chip with no
 * caret, so the chip's tooltip tells the seller how the text opens; the placeholder prompts
 * below stay Google's words (A1 item 5).
 */
export const CANVAS = {
  crop: 'Drag the handles to crop. Press Enter to finish',
  /* the chip while a crop is open (docs/archive/rounds/POLISH.md 2.5 item 50; polish/build/b4.md R8): one word;
     the sentence above stays the handles' tooltip */
  cropChip: 'Crop',
  wordArt: 'Type your text and press Enter',
  group: 'Group',
  /* the selected text object's chip tooltip (A1 items 3 and 4): the two ways into the text */
  editText: 'Double click to edit the text, or start typing',
  /* the multi selection chip: "3 objects" */
  objects: (count: number) => `${count} objects`,
  /* the rotation chip: "37°" */
  rotation: (degrees: number) => `${degrees}°`,
  /* the size chip while a handle is down, in sheet pixels: "480 × 64" */
  size: (width: number, height: number) => `${width} × ${height}`,
  /* the width chip while a table's column seam is down (docs/archive/rounds/RETURN.md 2.4 fix 5): "400 px" */
  width: (px: number) => `${px} px`,
  /* the button under the selected chart (docs/archive/rounds/FEATURES.md 2.2 rank 7) */
  editData: 'Edit data',
  /* the table's own controls (docs/archive/rounds/OBJECTS.md 3.3 item 4): the heads, their menu and the "+" */
  columnHead: (n: number) => `Column ${n}`,
  rowHead: (n: number) => `Row ${n}`,
  headDoc: 'Click to select the whole column or row; right click for its menu',
  headerRow: 'Header row',
  headerRowDoc: 'The first row at display weight with a rule under it',
  addColumn: 'Add a column',
  addColumnDoc: 'A column at the right edge, as wide as the last one. The table grows by it.',
  addRow: 'Add a row',
  addRowDoc: 'A row under the last one. The table grows by it.',
  tableFullColumns: 'A table has at most 20 columns',
  tableFullRows: 'A table has at most 20 rows',
} as const;

/**
 * The rulers and the guides (SPEC-2 0.77, 0.82, 6.1 rows 29 and 30): the View menu's labels and
 * the readout while a guide drags, in inches (120 px per inch on the 1600 by 900 sheet).
 */
export const GUIDES = {
  showRuler: 'Show ruler',
  hideRuler: 'Hide ruler',
  showGuides: 'Show guides',
  addVertical: 'Add vertical guide',
  addHorizontal: 'Add horizontal guide',
  clear: 'Clear guides',
  deleteGuide: 'Delete guide',
  /* "6.67 in": the guide's position while it drags */
  inches: (px: number) => `${(px / 120).toFixed(2)} in`,
} as const;

/**
 * The sentences Check slides prints for the canvas rules (SPEC-2 0.76, 0.96): the one note on a
 * slide arranged by hand and the two off-sheet findings. The rules live in the lint package; the
 * default view words test holds the sentences here.
 */
export const CHECKS = {
  arrangedByHand: 'This slide is arranged by hand. Apply layout re-flows it.',
  offSheet:
    'This object is outside the slide and will not show. Move it onto the slide or delete it.',
  pastEdge: "Part of this object is past the slide's edge and will not show.",
} as const;

/** Format options words of round two (SPEC-2 section 5, 10). */
export const FORMAT = {
  autofit: {
    title: 'Autofit',
    none: 'Do not autofit',
    shrink: 'Shrink text on overflow',
    grow: 'Resize shape to fit text',
    growNote: 'Available on a text box placed on the slide',
  },
  size: {
    width: 'Width',
    height: 'Height',
    lockAspect: 'Lock aspect ratio',
    rotate: 'Rotate',
    flipH: 'Flip horizontally',
    flipV: 'Flip vertically',
    /* a grammar slide's block before its first edit: the stage's box is not on hand */
    unplaced: 'Move or resize the object once to see its size here',
  },
  position: { from: 'From', topLeft: 'Top-left', center: 'Center', x: 'X', y: 'Y' },
  fitting: {
    indentation: 'Indentation',
    left: 'Left',
    padding: 'Padding',
    top: 'Top',
    bottom: 'Bottom',
    right: 'Right',
    valign: 'Vertical alignment',
    middle: 'Middle',
    paddingNote:
      'Padding and vertical alignment apply to a box, shape or text box placed on the slide',
  },
  text: {
    lineSpacing: 'Line spacing',
    single: 'Single',
    double: 'Double',
    custom: 'Custom',
    spaceBefore: 'Space before',
    spaceAfter: 'Space after',
    columns: 'Columns',
    textColor: 'Text color',
    highlightColor: 'Highlight color',
  },
  colour: {
    outlineColor: 'Outline color',
    outlineWeight: 'Outline weight',
  },
  picture: {
    replace: 'Replace image',
    crop: 'Crop image',
    mask: 'Mask',
    none: 'None',
    reset: 'Reset image',
    frame: 'Frame',
    /* the tail's word for the frame and the picture's name line (docs/archive/rounds/POLISH.md 2.5 item 40;
       polish/build/b4.md R4) */
    border: 'Border',
    name: 'Name',
    weight: 'Weight',
    color: 'Color',
    dash: 'Dash',
    anchor: 'Crop anchor',
    top: 'Top',
    centre: 'Center',
    /* the vector round (docs/archive/rounds/VECTOR.md 4.4): crop has no vector meaning, so the menu row, the
       toolbar's Crop button and the viewer's double click refuse an svg picture with one sentence;
       the viewer keeps its own copy of the words (it cannot import the chrome) and a test pins both */
    svgCrop: 'You can’t crop an SVG picture. Resize it instead',
  },
  adjustments: {
    transparency: 'Transparency',
    brightness: 'Brightness',
    contrast: 'Contrast',
    reset: 'Reset',
  },
  shadow: {
    enable: 'Drop shadow',
    color: 'Color',
    transparency: 'Transparency',
    angle: 'Angle',
    distance: 'Distance',
    blur: 'Blur radius',
  },
  line: {
    kind: 'Line type',
    start: 'Line start',
    end: 'Line end',
    weight: 'Weight',
    dash: 'Dash',
    bend: 'Bend',
    points: 'Points',
    pointsNote: 'To change the points, draw the line again',
    attached: (end: string, target: string) => `${end} is attached to ${target}`,
  },
  shape: { shape: 'Shape', adjust: 'Adjust' },
  list: {
    marker: 'Marker',
    bulleted: 'Bulleted',
    numbered: 'Numbered',
    preset: 'Preset',
    level: 'Level',
  },
  alt: { description: 'Description', doc: 'The description a screen reader reads for this object' },
  chartSlot: 'The chart’s data grid is not available here',
  detach: 'Detach',
  ruled: 'Ruled',
  changeShape: 'Change shape',
} as const;

/** The word art bar over the canvas (SPEC-2 0.14, 6.2). */
export const WORD_ART = {
  label: 'Word art',
  placeholder: 'Type your text and press Enter',
  insert: 'Insert',
  cancel: 'Cancel',
} as const;

/** What the shell says when the stage has not wired a canvas gesture yet (a snackbar, never a crash). */
export const CANVAS_NOTICES = {
  noEditor: (what: string) => `${what} works on the slide once it is focused`,
  noGuide: 'Right-click a guide to delete it',
  noCaret: 'Click inside a text box first',
} as const;

/** The right panel titles and their words (SPEC 12 "Panels"). */
export const PANELS = {
  themes: {
    title: 'Themes',
    light: 'Light',
    dark: 'Dark',
    appearance: 'Appearance',
    inThisPresentation: 'In this presentation',
    importTheme: 'Import Theme',
    importDoc: 'Copies another presentation’s theme and brand kit into this one',
    importTitle: 'Import a theme',
    importDone: (name: string) => `Theme imported: ${name}`,
    /* the history label of a pick (docs/DESIGN.md 7.6 item 3), what Version history lists */
    label: (name: string) => `Theme: ${name}`,
    /* the tile's tooltip: the theme's name and one sentence, no key */
    tip: (name: string) => `Applies ${name} to every slide. Your content stays.`,
    current: 'The presentation uses this theme',
  },
  /* the Brand kit panel (docs/archive/rounds/PRODUCT.md 4.1; B5a): the section names, the one line under each
     control and the snackbar sentences, in the marketer's words */
  brand: {
    /* question 10's default (docs/NEXT.md 4.1.3 item 21): one noun for the toolbar button, the
       Slide row and the panel */
    title: 'Theme',
    inThisPresentation: 'In this presentation',
    themes: 'Themes',
    kit: 'Brand kit',
    kitNone: 'Brand kit: none',
    kitOf: (parts: string) => `Brand kit: ${parts}`,
    editKit: 'Edit Kit',
    editKitDoc: 'Your colors, fonts and logo over the theme',
    appearance: 'Appearance',
    logo: 'Logo',
    logoLine: 'Shown on the title slide and in the corner of every slide',
    replace: 'Replace',
    replaceDoc:
      'Picks a picture file for the logo; it draws on the title slide and in the footer of every slide',
    remove: 'Remove',
    removeDoc: 'Takes the logo off the title slide and the footer of every slide',
    useDefault: 'Use the theme’s logo',
    useDefaultDoc: (theme: string) => `Draws the ${theme} theme’s logo again`,
    position: 'Position',
    titlePosition: 'On the title slide',
    footerPosition: 'In the footer',
    colors: 'Colors',
    light: 'Light',
    dark: 'Dark',
    hexDoc:
      'Six hex digits; typing previews on the slides, Enter keeps it, Escape puts the field back',
    fonts: 'Fonts',
    display: 'Display',
    displayDoc: 'The face of every heading',
    text: 'Text',
    textDoc: 'The face of the body text, captions and labels',
    footer: 'Footer',
    footerLogo: 'Logo',
    footerLogoDoc: 'The logo in the footer of every slide but the title',
    footerText: 'Text',
    footerTextDoc:
      'A line in the footer of every slide but the title, such as Confidential or the company name',
    footerTextPlaceholder: 'Confidential',
    logoKinds: { default: 'Theme’s logo', none: 'None', picture: 'Picture' },
    counter: 'Slide numbers',
    counterShow: 'Show',
    counterFormat: 'Format',
    counterSkip: 'Skip title slides',
    frame: 'Frame',
    frameRails: 'Rails',
    frameRailsLine: 'Rails: the margins at the sides of every slide',
    frameRules: 'Rules',
    frameRulesLine: 'Rules: the thin lines that frame the slide',
    frameCrosses: 'Crosses',
    frameCrossesLine: 'Crosses: the small marks at the frame’s corners',
    lexicon: 'Words that never translate',
    lexiconLine: 'Kept as written when this presentation is translated',
    lexiconPlaceholder: 'One name per line',
    /* the kit check at the panel's foot (the Glyphfield port, wave 2 item 6): the rows are the
       findings' own sentences (kit-check.ts) */
    check: 'Check',
    checkClear: 'Text reaches 4.5:1 and every other color 3:1 on Background in both appearances',
    fix: 'Fix',
    /* Import Kit at the panel's foot (kit-import.ts) */
    importKit: 'Import Kit',
    importDoc: 'Takes the colors of a Glyphfield kit, its ZIP or its tokens.json, in one change',
    importLabel: 'Brand kit: Import',
    /* `refused` names the file's roles the kit has no place for, joined by `andList` ('' for
       none), and `many` is true for two or more */
    imported: (count: number, file: string, refused: string, many: boolean) => {
      const taken =
        count === 1
          ? `1 color from ${file} is in the kit`
          : `${count} colors from ${file} are in the kit`;
      return refused === ''
        ? taken
        : `${taken}; ${many ? `its roles ${refused} have` : `its role ${refused} has`} no place in it`;
    },
    importFailed: (reason: string) => `The kit could not be imported: ${reason}`,
    reset: (kit: string) => `Reset to ${kit}`,
    resetDoc: (theme: string) =>
      `Removes this presentation’s brand kit; every slide draws the ${theme} theme`,
    resetDone: (kit: string) => `Reset to ${kit}`,
    logoEverySlide: 'Your logo is on every slide',
    logoRemoved: 'The logo is off every slide',
    logoDefault: (theme: string) => `The ${theme} theme’s logo is on every slide`,
    uploadFailed: (reason: string) => `The logo didn’t upload: ${reason}`,
    useOnEverySlide: 'Use on every slide',
    useOnEverySlideDoc:
      'Makes this picture the logo on the title slide and in the footer of every slide',
    noKitYet: 'You can’t change the theme here yet',
  },
  formatOptions: {
    title: 'Format options',
    sections: [
      'Size & rotation',
      'Position',
      'Layout',
      'Text',
      'Color',
      /* the picture's section reads Image options, Google's words (docs/archive/rounds/PRODUCT.md section 2 rank 10) */
      'Image options',
      'Table',
      'List',
      'Alt text',
    ],
    empty: 'Select something on the slide to see its options',
  },
  versionHistory: {
    title: 'Version history',
    onlyNamed: 'Only show named versions',
    restore: 'Restore this version',
    name: 'Name this version',
    copy: 'Make a copy',
    /* SPEC-3 5.7, 0.45: Show changes at the panel's bottom, the window rows and the two disabled delete rows */
    showChanges: 'Show changes',
    nameCurrent: 'Name this version',
    deleteOlder: 'Delete this and older versions',
    deleteHistory: 'Delete history',
    earlierEdits: 'Earlier edits',
    changes: (n: number) => (n === 1 ? '1 change' : `${n} changes`),
    namedCap: (oldest: string) =>
      `This presentation already has 40 named versions. Remove the name from ${oldest} to add one`,
  },
  suggestions: { title: 'Suggestions for this slide', fix: 'Fix' },
  changeHistory: { title: 'Change history' },
  picturesMaterials: { title: 'Pictures and materials' },
  /* round three (SPEC-3 5.3, 5.5, 5.7, 0.27): the three collaboration panels and the Edit HTML panel */
  comments: { title: 'Comments', empty: 'No comments yet' },
  inbox: { title: 'Notifications', empty: 'Nothing new' },
  activity: { title: 'Activity', empty: 'No activity yet' },
  editHtml: {
    title: 'Edit HTML',
    apply: 'Apply',
    note: 'The block shows inside a frame; its HTML is edited here',
  },
  /* round two (SPEC-2 section 5, 10): the Diagram panel and the Chart data section */
  diagram: {
    title: 'Diagram',
    types: ['Grid', 'Hierarchy', 'Timeline', 'Process', 'Relationship', 'Cycle'],
    insert: 'Insert',
  },
  chart: {
    title: 'Chart data',
    type: 'Chart type',
    legend: 'Legend',
    numberFormat: 'Number format',
    showValues: 'Show values',
    addSeries: 'Add series',
    addCategory: 'Add category',
    remove: 'Remove',
    series: (n: number) => `Series ${n}`,
    category: (n: number) => `Category ${n}`,
  },
  /* the Animate panel (HTML-SLIDES-DESIGN 2.5, its first part): the selected object's effects */
  animate: {
    title: 'Animate',
    empty: 'Select an object on the slide to animate it',
    none: 'No animation yet',
    add: 'Add animation',
    effect: 'Effect',
    start: 'Start',
    delay: 'Delay in seconds',
    duration: 'Duration in seconds',
    remove: 'Remove',
    timeRange: 'Use a number of seconds from 0 to 60',
  },
} as const;

/** The Download dialog's progress sentences of the batched export (SPEC-2 0.31, 8.1). */
export const DOWNLOAD_PROGRESS = {
  preparing: (slide: number, total: number, left: string) =>
    `Preparing slide ${slide} of ${total}, about ${left} left`,
  merging: 'Merging your file',
  ready: 'Your file is ready',
} as const;

/** The filmstrip (SPEC 12 "Filmstrip"). */
export const FILMSTRIP = {
  skipped: 'Skipped: not shown when presenting or in downloads',
  /* a card's sentence, its accessible description (docs/REBUILD.md section 9 decision 5) */
  card: 'Opens the slide; drag it to move it, or right click for its menu',
  empty: 'Click + to add a slide',
  gtLayouts: 'More layouts',
} as const;

/** The PowerPoint import refusal (SPEC 12 "Import"). */
export const IMPORT_PPTX =
  'Turboslide can’t open PowerPoint files yet. Import a Turboslide file (.zip), or copy the text from the file and paste it';

/** Present mode and Presenter view (SPEC 12 "Present mode"). */
export const PRESENT = {
  counter: (index: number, total: number) => `${index} of ${total}`,
  openNotes: 'Open speaker notes',
  laser: 'Turn on the laser pointer',
  exit: 'Exit',
  pause: 'Pause',
  reset: 'Reset',
  notes: 'Speaker notes',
  noNotes: 'No speaker notes for this slide',
  audienceTools: `Audience tools · ${STUB_PREFIX}`,
} as const;

/** Errors and interruptions (SPEC 11.3; SPEC-3 6.8 holds the round three refusals in REFUSALS). */
export const ERRORS = {
  keepOrTheirs: 'This slide changed while you were editing. Keep mine or Use theirs',
  pictureSize: 'Pictures up to 25 MB',
} as const;

/**
 * The Logo dialog's own words (the features round, docs/archive/rounds/FEATURES.md 4.3; build/b1.md R3). The
 * seller sentences the dialog shares with the server (the lead, the every slide check and its
 * line, the empty state, the licence sentences) are `LOGO_WORDS` in logo-model.ts, so the dialog
 * and the server say one thing; dialogs/Logo.tsx composes the two.
 */
export const LOGO_DIALOG = {
  title: 'Logo',
  search: 'Company name',
  searchDoc: 'Type a company name; the first match is selected and Enter inserts it',
  groups: { brand: 'Your brand', recent: 'Recent', results: 'Results' },
  insert: 'Insert',
  replace: 'Replace',
  insertDoc: 'Adds the selected logo to the slide as a picture, sized as a logo',
  replaceDoc: 'Puts the selected logo in the same box',
  everySlideWaits:
    'Arrives with the logo placement; until then a picture’s Use on every slide row does it',
  legal: 'https://thesvg.org/legal',
  upload: 'Upload',
  uploadDoc: 'Opens the file chooser for a PNG, JPEG, WebP or GIF',
  guidelines: 'brand guidelines',
  site: 'the brand’s site',
  more: 'More',
  includeCloud: 'Include cloud service icons',
  includeCloudDoc: 'Adds the AWS, Azure, Google Cloud and Kubernetes icon sets to the results',
  searching: 'Searching thesvg.org',
  tileDoc: (title: string, sentence: string) => `${title}, ${sentence}; a click inserts it`,
  kitTileDoc: (name: string) => `${name}’s logo, from the theme`,
  assetTileDoc: 'A logo this presentation already holds',
  noMarkReplace: 'The theme mark cannot replace a picture. Pick a logo or upload a file',
  noEditor: SNACKBARS.noFilePicker,
  /** the sentence a route answer that is not JSON or not 200 reads as */
  routeFailed: (status: number) => `thesvg.org didn’t answer (${status}). Try again in a minute`,
} as const;

/** The words of Tailor's Find the logo slot (docs/archive/rounds/FEATURES.md 4.5; build/b1.md R3). */
/**
 * The Shader gallery and the Background dialog's Shader row (the features round, ship two,
 * docs/archive/rounds/FEATURES.md 5.4, 5.5; build/b1.md R3): the title, the one sentence under it, the search
 * field, the category chips, the empty state, the tile docs, the alt, the Background row's words
 * and the one failure sentence of 5.5, which the server's RenderError answers byte for byte
 * (apps/studio/src/server/shader-frames.ts imports it; build/b7.md R4).
 */
export const SHADER_GALLERY = {
  /* Round 1 (docs/NEXT.md 4.1.3 item 21, question 10's default): the gallery Insert > Animated
     pattern opens reads the seller's noun. The block's own words (the chip, the Format options
     section, the alt and the history label below) and the Background row keep "Shader" until their
     owners take the noun with the row shaders.insert.words (round1/build/b3a.md request 4) */
  title: 'Animated pattern',
  sentence:
    'Each still shows the pattern in one preset. On the slide the pattern takes your theme’s colors',
  search: 'Search patterns',
  searchDoc: 'The name, what it draws, or its engine',
  categories: 'Categories',
  all: 'All',
  allDoc: 'Every animated pattern',
  categoryDoc: (label: string) => `The ${label.toLowerCase()} patterns`,
  engines: 'Engines',
  engineDoc: (label: string) => `The patterns ${label} renders`,
  empty: (query: string) => `No pattern matches “${query}”`,
  presetDoc: (label: string, preset: string) => `Inserts ${label} with the ${preset} preset`,
  alt: (label: string) => `The ${label.toLowerCase()} shader`,
  insertLabel: 'Shader',
  /* the Background dialog's Shader row (5.4, 5.5) */
  background: 'Shader',
  backgroundDoc: 'A shader behind everything on the slide, still at one frame; Place writes it',
  choose: 'Choose',
  chooseDoc: 'The shader library: one click picks a shader, Place puts it behind the slide',
  place: 'Place',
  placeDoc: 'Renders the shader’s frame and places it behind the slide',
  placing: (seconds: number) => (seconds > 0 ? `Placing, ${seconds} s` : 'Placing'),
  options: 'Shader options',
  optionsDoc: 'Opens Format options at the Shader section',
  currentDoc: 'The shader behind this slide',
  /* the one failure sentence of 5.5 (the server's RenderError answers the same words) */
  placeFailed:
    'Turboslide couldn’t render the frame. Try again, or place the shader without a frame',
  pickWords: (label: string, preset: string) => `${label}, ${preset}`,
} as const;

export const TAILOR_LOGO = {
  find: (to: string) => `Find the ${to} logo`,
  findDoc: 'Shows the logo thesvg.org has for this name; a click stores it for Apply',
  found: (title: string) => `The ${title} logo is ready; Apply puts it where the old logo was`,
  storing: 'Storing the logo',
} as const;

/**
 * The engineering words that never reach the default view (SPEC 12, R07 rule 22; SPEC-2 section
 * 10 adds the words of the canvas work, the marks and the process words `round`, `convert`,
 * `conversion` and `measure`). The default view words test greps every label, tooltip and stub
 * clause in the menu model for them, outside Tools > Advanced and Extensions > Agent access.
 * Matched as whole words, case insensitive; `block id`, `JSON pointer`, `mark span` and
 * `preset id` are phrases. The nouns "canvas", "object", "guide" and "ruler" are Google's words
 * and allowed.
 */
export const FORBIDDEN_DEFAULT_VIEW_WORDS: ReadonlyArray<string> = [
  'lint',
  'source',
  'lease',
  'revision',
  'grammar',
  'freeform',
  'kind',
  'toolchain',
  'agent',
  'block id',
  'JSON pointer',
  'flatten',
  'native',
  'twin',
  'mutation',
  'reducer',
  'palette',
  'MCP',
  /* round two (SPEC-2 section 10) */
  'layer',
  'overlay',
  'trim',
  'span',
  'avLst',
  'prstGeom',
  'custGeom',
  'snapshot',
  'batch',
  'mark span',
  'run',
  'glyph',
  'preset id',
  'numCol',
  'round',
  /* the canvas (SPEC-2 section 10): the first write's change of layout is never named to a person */
  'convert',
  'conversion',
  'measure',
  /* Round 1 (docs/NEXT.md 4.1.3 item 22; audit-clutter 59 to 70): the process and hosting words
     the clutter audit read in the default view, which no label or tooltip carries any more */
  'tested',
  'end to end',
  'bundle',
  'Blob store',
  'server instance',
  'this Turboslide',
];

/** The forbidden words a text contains, as written in the list; empty when it is clean. */
export function forbiddenWordsIn(text: string): string[] {
  return FORBIDDEN_DEFAULT_VIEW_WORDS.filter((word) =>
    new RegExp(`(^|[^A-Za-z])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(
      text,
    ),
  );
}
