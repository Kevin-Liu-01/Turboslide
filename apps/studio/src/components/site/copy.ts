import { SITE } from '@turboslide/theme/brand/site';

/**
 * Every word of /home, the bar and the footer in one module, so copy.test.ts reads one file. Plain
 * technical English: one idea per sentence, active voice, present tense, no em dash, no metaphor.
 * Headings and links are in sentence case, buttons in Title Case. The h1 names no product, since
 * the bar above it does.
 */

const REPOSITORY = SITE.repository;
const GITHUB_FILE = `${REPOSITORY}/blob/main`;
/** Kevin Liu, the maker the footer names. */
const MAKER = 'https://www.kevinliu.studio';

export const NAV = {
  skip: 'Skip to Content',
  lockup: { word: 'Turboslide', name: 'Turboslide home' },
  /* `wide` links leave the bar under 1024 px, where the band has room for two (site.css); the
     footer carries every one */
  links: [
    { id: 'site.nav.features', label: 'Features', href: '/features', external: false, wide: false },
    { id: 'site.nav.docs', label: 'Documentation', href: '/docs', external: false, wide: false },
    { id: 'site.nav.about', label: 'About', href: '/about', external: false, wide: true },
    { id: 'site.nav.faq', label: 'FAQ', href: '/faq', external: false, wide: true },
    { id: 'site.nav.github', label: 'GitHub', href: REPOSITORY, external: true, wide: true },
  ],
  newPresentation: { label: 'New Presentation', href: '/new' },
} as const;

/** The h1 in its four runs of words; the two rows stand after `people` and after `agents`. */
export const TITLE = {
  before: 'Presentations for',
  people: 'people',
  and: 'and',
  agents: 'agents',
} as const;

export const TITLE_TEXT = `${TITLE.before} ${TITLE.people} ${TITLE.and} ${TITLE.agents}`;

/**
 * The people of the title's first row: the generated names the product gives a visitor without
 * an account (`labelFor` of packages/identity/src/labels.ts: a word of LABEL_WORDS and a number),
 * never a real person's name, each drawn as a pointer in one of the live hues (slots 1 to 5).
 */
export const PEOPLE = [
  { name: 'Cobalt 118', hue: 1 },
  { name: 'Argon 905', hue: 2 },
  { name: 'Titanium 471', hue: 3 },
  { name: 'Neon 260', hue: 4 },
  { name: 'Xenon 734', hue: 5 },
] as const;

/** The agents of the second row, by their brand ids (agent-marks.tsx), each drawn as its mark. */
export const AGENTS = [
  { brand: 'claude-code' },
  { brand: 'codex' },
  { brand: 'openclaw' },
  { brand: 'hermes' },
] as const;

/**
 * The agent writing the title: Claude Code's caret after "agents" with the flag the editor gives
 * an agent at work, its mark and the step it names. The flag is drawn from the caret's
 * `data-flag`, so the h1's text stays the sentence.
 */
export const CARET = { brand: 'claude-code', flag: 'Claude Code: writing the title' } as const;

/**
 * What pressing an avatar does, read by a screen reader after the avatar's name (each button's
 * `aria-describedby`); the label a pointer or the focus lifts names the avatar alone.
 */
export const AVATAR_PRESS = {
  person: {
    id: 'site-press-person',
    sentence: 'This button brings this person into the editor below for a short visit.',
  },
  agent: {
    id: 'site-press-agent',
    sentence: 'This button tells this agent to take its next step in the editor below.',
  },
} as const;

export const HERO = {
  lead: 'Make slides in the browser. Every menu command is also an action that an agent can run over the command line, MCP or HTTP.',
  primary: { label: 'New Presentation', href: '/new', id: 'site.hero.new' },
  secondary: { label: 'Open the Example Deck', href: '/deck/gt-brand', id: 'site.hero.example' },
  /** the row of covers and what each does; a cover is a picture, so these are its names alone */
  covers: {
    name: 'Themes',
    cover: (theme: string): string => `Show this presentation in the ${theme} theme`,
  },
  figure: {
    alt: 'The Turboslide editor shows a presentation titled Northwind quarterly review. The top holds its name, the tools, and the Share and Slideshow buttons. The filmstrip on the left holds five slides, the stage shows the title slide, and the Format options panel is on the right. The pointers of Claude Code and Codex are on the slide.',
    frameTitle: 'The Turboslide editor with Claude Code and Codex',
  },
} as const;

/**
 * The sections after the hero. Each chapter (Chapters.tsx) is a live editor that plays one part of
 * the deck's story (try/story.ts) under its heading, with one sentence that says what the editor
 * cannot show. The themes (ThemeShow.tsx) are one slide drawn nine times.
 */
export const STORY = {
  /** each chapter's editor frame, named for the screen reader */
  frameTitle: (heading: string): string => `The Turboslide editor, ${heading}`,
  chapters: [
    {
      id: 'agents',
      heading: 'Agents edit beside you',
      lead: 'Claude Code and Codex build a slide, ask each other in comments and answer with edits.',
    },
    {
      id: 'features',
      heading: 'Charts and tables in every theme',
      lead: 'Every deck downloads as PowerPoint with its text still editable.',
    },
    {
      id: 'together',
      heading: 'Edit together',
      lead: 'People and agents open the same link and talk in comments on the slide.',
    },
    {
      id: 'present',
      heading: 'Present from the editor',
      lead: 'The slideshow starts from any slide, and the deck you edit is the deck you show.',
    },
  ],
  themes: {
    heading: 'One deck in nine themes',
    name: 'Themes',
    alt: (theme: string): string => `A title slide in the ${theme} theme`,
  },
} as const;

/**
 * The footer of every site page and the docs (SiteFooter.tsx): the lockup with the mark,
 * four columns of links, then the maker, the build and the appearance switch.
 */
export const FOOTER = {
  /** the lockup's name on /home, where it goes back to the top, and on every other page */
  top: 'Turboslide, back to the top',
  home: 'Turboslide home',
  nav: 'Footer',
  columns: [
    {
      id: 'product',
      title: 'Product',
      links: [
        { label: 'New presentation', href: '/new', external: false },
        /* the row decks.home.your-presentations opens /decks from here */
        { label: 'Your presentations', href: '/decks', external: false },
        { label: 'Features', href: '/features', external: false },
        { label: 'The example deck', href: '/deck/gt-brand', external: false },
      ],
    },
    {
      id: 'agents',
      title: 'Agents',
      links: [
        { label: 'Command line', href: '/docs/agents/cli', external: false },
        { label: 'MCP', href: '/docs/agents/mcp', external: false },
        { label: 'HTTP', href: '/docs/agents/http', external: false },
        { label: 'Skills', href: '/docs/agents/skills', external: false },
        { label: 'llms.txt', href: '/llms.txt', external: false },
      ],
    },
    {
      id: 'docs',
      title: 'Docs',
      links: [
        { label: 'Getting started', href: '/docs', external: false },
        { label: 'Sharing', href: '/docs/sharing', external: false },
        { label: 'Export', href: '/docs/export', external: false },
        { label: 'Self-hosting', href: '/docs/self-hosting', external: false },
      ],
    },
    {
      id: 'project',
      title: 'Project',
      links: [
        { label: 'About', href: '/about', external: false },
        { label: 'FAQ', href: '/faq', external: false },
        { label: 'GitHub', href: REPOSITORY, external: true },
        { label: 'MIT License', href: `${GITHUB_FILE}/LICENSE`, external: true },
        {
          label: 'Third party notices',
          href: `${GITHUB_FILE}/THIRD_PARTY_NOTICES.md`,
          external: true,
        },
      ],
    },
  ],
  made: { name: 'Kevin Liu', href: MAKER },
  build: {
    label: 'Version 1',
    name: (commit: string): string => `Version 1 at ${commit}, the commit on GitHub`,
    href: (commit: string): string => `${REPOSITORY}/commit/${commit}`,
  },
  appearance: { name: 'Appearance', light: 'Light', dark: 'Dark' },
} as const;
