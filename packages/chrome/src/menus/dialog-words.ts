/**
 * The dialog titles and their control words (SPEC 12 "Dialogs"), in a module that imports
 * nothing: `Dialog.tsx`, `ConfirmDialog.tsx` and `dialogs/DeleteForever.tsx` read `DIALOGS` here, so
 * the trash page's confirm loads without `./strings.ts`, which carries the auth words and every
 * other table (the precedent is `./page-words.ts`, hardening HR-PC#2; rebuild lane 5's request).
 */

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
