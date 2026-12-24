// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACTION_IDS } from '@turboslide/schema/actions';
import type { Block } from '@turboslide/schema/blocks';
import type { TableBlock } from '@turboslide/schema/blocks/table';
import { workedDocument } from '@turboslide/schema/fixtures';
import { pagePreference } from '@turboslide/viewer/live-plan';

import { stampPreferences } from '../chrome-preferences';
import { RETIRED_KEYS_STORAGE, SETTINGS_STORAGE } from '../editor-shell';
import type { EditorShellInput } from '../editor-shell';
import { EditorShell } from '../EditorShell';
import { resetLook, setLook } from '../customize';
import { cn } from '../lib/cn';
import { MENUS, TOOLBAR_HEAD, TOOLBAR_TAIL_DEFAULT } from '../menus/model';
import { FORBIDDEN_DEFAULT_VIEW_WORDS, SNACKBARS, forbiddenWordsIn } from '../menus/strings';
import { ShellContext } from '../shell-context';
import type { ShellState } from '../shell-context';
import { useSnackbar } from '../Snackbar';
import { TIP_ID, hideTooltip, resetTooltipTiming } from '../Tooltip';

// The editor shell rendered in its default state (gslides-parity SPEC 11.1, 12, 13, 14.2): the
// title row, the panel with the ten menus, the toolbar in the order of 3.1, the side panel toggle;
// no engineering word in the default view's text or tooltips; no action id or JSON pointer in a
// tooltip; the File menu opens from the Menus key, closes on Esc and returns focus; Ctrl+Shift+F is compact mode and
// Esc restores it; Cmd+/ opens the shortcuts dialog; a retired letter shows its sentence once and
// changes nothing; File > Details opens its dialog; Format options opens on the slide's options.

const doc = workedDocument();
const SLIDE = 'content-rule';

function shellState(overrides: Partial<ShellState> = {}): ShellState {
  const items = Object.keys(doc.slides).map((id) => ({ id, title: id }));
  return {
    id: 'edit:worked',
    modes: ['slide', 'grid', 'book'],
    keys: 'paged',
    noun: 'slide',
    items,
    paged: items,
    mode: 'slide',
    density: 'thumbs',
    sidebarOpen: true,
    sidebarShown: true,
    panelOpen: false,
    helpOpen: false,
    present: false,
    narrow: false,
    active: SLIDE,
    index: items.findIndex((item) => item.id === SLIDE),
    dir: 'next',
    total: items.length,
    ready: true,
    setMode: vi.fn(),
    setDensity: vi.fn(),
    setSidebar: vi.fn(),
    setPanel: vi.fn(),
    setHelp: vi.fn(),
    setPresent: vi.fn(),
    select: vi.fn(),
    step: vi.fn(),
    say: vi.fn(),
    ...overrides,
  };
}

/* the viewer shell's root as ViewerShell.tsx draws it: `is-compact` follows the shell's report */
function Harness({ input, shell }: { input: EditorShellInput; shell: ShellState }) {
  const snackbar = useSnackbar();
  const stageRef = createRef<HTMLDivElement>();
  const [compact, setCompact] = useState(false);
  return (
    <ShellContext value={shell}>
      <div className={cn('pt-viewer is-editor', compact && 'is-compact')}>
        <EditorShell
          input={input}
          sidebar={<aside className="pt-sb" />}
          stageRef={stageRef}
          snackbar={snackbar}
          onCompactChange={setCompact}
        >
          <div className="ts-stage" />
        </EditorShell>
      </div>
    </ShellContext>
  );
}

/**
 * The shell's own stylesheet in the document, so computed styles read the compact rules (Vitest
 * empties a CSS import, `?raw` included, so the file is read from disk next to this test).
 */
function withShellCss(): void {
  const here = import.meta.dirname ?? join(fileURLToPath(import.meta.url), '..');
  const style = document.createElement('style');
  style.setAttribute('data-test-css', 'editor-shell');
  style.textContent = readFileSync(join(here, '..', 'EditorShell.css'), 'utf8');
  document.head.appendChild(style);
}

/** Opens the menus from the band's Menus key and picks a menu's name; answers the name. */
function openMenu(container: HTMLElement, menu: string): HTMLElement {
  const nameOf = () => document.querySelector<HTMLElement>(`[data-control="menubar.${menu}"]`);
  if (nameOf() === null)
    fireEvent.click(container.querySelector('[data-control="toolbar.menus"]') as HTMLElement);
  const name = nameOf();
  if (name === null) throw new Error(`no menu ${menu}`);
  if (name.getAttribute('aria-expanded') !== 'true') fireEvent.click(name);
  return name;
}

/** Opens a menu and clicks the row (through its submenu rows, in order). */
function clickMenuPath(container: HTMLElement, menu: string, ...ids: string[]): void {
  openMenu(container, menu);
  for (const id of ids) {
    const row = document.querySelector(`[data-menu-item="${id}"]`);
    if (!(row instanceof HTMLElement)) throw new Error(`no row ${id}`);
    fireEvent.click(row);
  }
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

const dispatch = vi.fn(() => Promise.resolve({}));

function input(extra: Partial<EditorShellInput> = {}): EditorShellInput {
  return { deckId: doc.deck.id, document: doc, slideId: SLIDE, revision: 412, dispatch, ...extra };
}

/** Every word of the default view: the shell's text and its tooltips (data-tip), outside Tools > Advanced. */
function defaultViewText(root: HTMLElement): string[] {
  const out: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.closest('[data-menu-item^="tools.advanced"]')) continue;
    const tip = el.getAttribute('data-tip');
    if (tip) out.push(tip);
    const label = el.getAttribute('aria-label');
    if (label) out.push(label);
  }
  out.push(root.textContent ?? '');
  return out;
}

const ACTION_ID = new RegExp(`\\b(${ACTION_IDS.map((id) => id.replace('.', '\\.')).join('|')})\\b`);
const POINTER = /(^|\s)\/[a-z]+(\/|\s|$)/;

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  localStorage.clear();
  dispatch.mockClear();
});

afterEach(async () => {
  hideTooltip();
  cleanup();
  resetLook();
  document.head.querySelector('[data-test-css]')?.remove();
  /* useMountEffect defers its cleanup by one task, so the unmounted shell's keydown listener
     would otherwise still see the next test's first key */
  vi.useRealTimers();
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe('Tools > Preferences: Match the system, Reduce motion and Show tooltips (the Glyphfield port, PLAN.md wave 1 item 7)', () => {
  afterEach(() => {
    stampPreferences({});
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.theme;
    resetTooltipTiming();
  });

  /* each row renders the whole shell, twice in the first; 15 s for a loaded machine */
  it(
    'Reduce motion stamps data-reduce-motion on the root and keeps it per browser; a stored one is stamped on mount',
    { timeout: 15_000 },
    () => {
      const first = render(<Harness input={input()} shell={shellState()} />);
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(false);
      clickMenuPath(
        first.container,
        'tools',
        'tools.preferences',
        'tools.preferences.reduceMotion',
      );
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(true);
      expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE) ?? '{}').reduceMotion).toBe(true);
      clickMenuPath(
        first.container,
        'tools',
        'tools.preferences',
        'tools.preferences.reduceMotion',
      );
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(false);
      expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE) ?? '{}').reduceMotion).toBe(false);
      cleanup();
      localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ reduceMotion: true }));
      const { container } = render(<Harness input={input()} shell={shellState()} />);
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(true);
      openMenu(container, 'tools');
      fireEvent.click(
        document.querySelector('[data-menu-item="tools.preferences"]') as HTMLElement,
      );
      expect(
        document
          .querySelector('[data-menu-item="tools.preferences.reduceMotion"]')
          ?.getAttribute('aria-checked'),
      ).toBe('true');
    },
  );

  it(
    'Play animated patterns stamps the root at once, so the editor and the show hold or move without a reload',
    { timeout: 15_000 },
    () => {
      /* post-deploy review: Off was stored but the root carried no data-hold-live until a reload,
         and In the show only after Off kept holding until a Reduce motion toggle */
      const { container } = render(<Harness input={input()} shell={shellState()} />);
      const pick = (word: 'on' | 'show' | 'off') =>
        clickMenuPath(
          container,
          'tools',
          'tools.preferences',
          'tools.preferences.playShaders',
          `tools.preferences.playShaders.${word}`,
        );
      const root = document.documentElement;
      pick('off');
      expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE) ?? '{}').playShaders).toBe('off');
      expect(root.hasAttribute('data-hold-live')).toBe(true);
      expect(pagePreference()).toBe('off');
      pick('show');
      expect(root.hasAttribute('data-hold-live')).toBe(false);
      expect(pagePreference()).toBe('show');
      pick('on');
      expect(root.hasAttribute('data-play-live')).toBe(true);
      expect(pagePreference()).toBe('on');
      pick('show');
      expect(root.hasAttribute('data-play-live')).toBe(false);
      expect(pagePreference()).toBe('show');
    },
  );

  it(
    "an editor reached from /home by a move inside the app removes the landing's Pause Motion on mount, so its menus open and its motion follows Reduce motion alone",
    { timeout: 15_000 },
    () => {
      /* Pause Motion pressed on /home, then a link inside the app: the document keeps the
         landing's attribute, and the landing's guard (home/motion.css) pauses every animation */
      const guard = document.createElement('style');
      guard.setAttribute('data-test-css', 'landing-guard');
      guard.textContent =
        "html[data-motion='paused'] * { animation-play-state: paused !important; }";
      document.head.appendChild(guard);
      document.documentElement.dataset.motion = 'paused';
      const first = render(<Harness input={input()} shell={shellState()} />);
      expect(document.documentElement.hasAttribute('data-motion')).toBe(false);
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(false);
      openMenu(first.container, 'file');
      const menu = document.querySelector<HTMLElement>('[role="menu"]');
      expect(menu).not.toBeNull();
      expect(getComputedStyle(menu as HTMLElement).animationPlayState).not.toBe('paused');
      cleanup();
      /* with Reduce motion stored, the editor's motion is the preference's alone */
      document.documentElement.dataset.motion = 'paused';
      localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ reduceMotion: true }));
      render(<Harness input={input()} shell={shellState()} />);
      expect(document.documentElement.hasAttribute('data-motion')).toBe(false);
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(true);
    },
  );

  it(
    'Show tooltips off shows no plate on a hover and keeps every data-tip; on again shows it',
    { timeout: 15_000 },
    () => {
      vi.useFakeTimers();
      try {
        showTooltipsRow();
      } finally {
        /* the shell leaves under the fake clock: its deferred cleanup (useMountEffect) runs before
         the real clock returns, or its keydown listener would see the next rows' keys */
        cleanup();
        act(() => {
          vi.runOnlyPendingTimers();
        });
        vi.useRealTimers();
      }
    },
  );

  function showTooltipsRow(): void {
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    clickMenuPath(container, 'tools', 'tools.preferences', 'tools.preferences.showTooltips');
    expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE) ?? '{}').showTooltips).toBe(false);
    expect(document.documentElement.hasAttribute('data-hide-tooltips')).toBe(true);
    const share = container.querySelector<HTMLElement>('[data-tip]')!;
    expect(share.getAttribute('data-tip')).not.toBe('');
    const hover = (x: number) => {
      fireEvent.mouseMove(document.body, { clientX: x, clientY: x });
      fireEvent.mouseEnter(share);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      const tip = document.getElementById(TIP_ID);
      const up = tip !== null && !tip.hidden;
      fireEvent.mouseLeave(share);
      return up;
    };
    expect(hover(10)).toBe(false);
    clickMenuPath(container, 'tools', 'tools.preferences', 'tools.preferences.showTooltips');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(hover(20)).toBe(true);
  }

  it(
    'Match the system forgets the stored appearance and the theme’s dual key and draws the system’s appearance',
    { timeout: 15_000 },
    () => {
      localStorage.setItem('ts-chrome-appearance', 'dark');
      localStorage.setItem('gt-theme', 'dark');
      localStorage.setItem('gt-deck-theme', 'dark');
      /* the root's boot script stamps the stored theme before the shell mounts */
      document.documentElement.dataset.theme = 'dark';
      const { container } = render(<Harness input={input()} shell={shellState()} />);
      expect(document.documentElement.dataset.theme).toBe('dark');
      clickMenuPath(
        container,
        'tools',
        'tools.preferences',
        'tools.preferences.appearance',
        'tools.preferences.appearance.system',
      );
      /* the stubbed system answers light (beforeEach) */
      expect(document.documentElement.dataset.theme).toBe('light');
      expect(localStorage.getItem('ts-chrome-appearance')).toBeNull();
      expect(localStorage.getItem('gt-theme')).toBeNull();
      expect(localStorage.getItem('gt-deck-theme')).toBeNull();
      openMenu(container, 'tools');
      fireEvent.click(
        document.querySelector('[data-menu-item="tools.preferences"]') as HTMLElement,
      );
      fireEvent.click(
        document.querySelector('[data-menu-item="tools.preferences.appearance"]') as HTMLElement,
      );
      expect(
        document
          .querySelector('[data-menu-item="tools.preferences.appearance.system"]')
          ?.getAttribute('aria-checked'),
      ).toBe('true');
    },
  );

  it(
    'another tab’s toggle reaches an open editor: the stamps and the menu’s checks follow, and the next toggle keeps it',
    { timeout: 15_000 },
    () => {
      const { container } = render(<Harness input={input()} shell={shellState()} />);
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(false);
      /* the other tab writes the record and the browser tells this tab with a storage event */
      localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ reduceMotion: true }));
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_STORAGE }));
      });
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(true);
      openMenu(container, 'tools');
      fireEvent.click(
        document.querySelector('[data-menu-item="tools.preferences"]') as HTMLElement,
      );
      expect(
        document
          .querySelector('[data-menu-item="tools.preferences.reduceMotion"]')
          ?.getAttribute('aria-checked'),
      ).toBe('true');
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      /* this tab's own toggle of another row writes the record with the other tab's choice kept */
      clickMenuPath(container, 'tools', 'tools.preferences', 'tools.preferences.showTooltips');
      const stored = JSON.parse(localStorage.getItem(SETTINGS_STORAGE) ?? '{}');
      expect(stored.reduceMotion).toBe(true);
      expect(stored.showTooltips).toBe(false);
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(true);
    },
  );

  it(
    'another tab’s write leaves this tab’s per session settings: the announcements and the zoom stay (review 3 A)',
    { timeout: 15_000 },
    async () => {
      const { container } = render(<Harness input={input()} shell={shellState()} />);
      /* the check of a row, read with its menu open, then the menu closed */
      const checkOf = (menu: string, ...ids: string[]): string | null => {
        clickMenuPath(container, menu, ...ids.slice(0, -1));
        const row = document.querySelector(`[data-menu-item="${ids[ids.length - 1]}"]`);
        const checked = row?.getAttribute('aria-checked') ?? null;
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
        return checked;
      };
      clickMenuPath(
        container,
        'tools',
        'tools.preferences',
        'tools.preferences.collaboratorAnnouncements',
      );
      clickMenuPath(container, 'view', 'view.zoom', 'view.zoom.200');
      await flush();
      expect(
        checkOf('tools', 'tools.preferences', 'tools.preferences.collaboratorAnnouncements'),
      ).toBe('true');
      expect(checkOf('view', 'view.zoom', 'view.zoom.200')).toBe('true');
      /* another editor turns Reduce motion on (or the show picks Play shaders) */
      localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ reduceMotion: true }));
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_STORAGE }));
      });
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(true);
      expect(checkOf('tools', 'tools.preferences', 'tools.preferences.reduceMotion')).toBe('true');
      expect(
        checkOf('tools', 'tools.preferences', 'tools.preferences.collaboratorAnnouncements'),
      ).toBe('true');
      expect(checkOf('view', 'view.zoom', 'view.zoom.200')).toBe('true');
      expect(checkOf('view', 'view.zoom', 'view.zoom.fit')).toBe('false');
      /* a cleared storage returns the stored keys to their defaults and keeps the session's */
      localStorage.clear();
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key: null }));
      });
      expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(false);
      expect(
        checkOf('tools', 'tools.preferences', 'tools.preferences.collaboratorAnnouncements'),
      ).toBe('true');
      expect(checkOf('view', 'view.zoom', 'view.zoom.200')).toBe('true');
    },
  );
});

describe('the editor shell in its default state', () => {
  it('draws the title row, the ten menus, the toolbar of 3.1 and the side panel toggle, and no bottom bar', () => {
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    expect(container.querySelector('.ts-title-row')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Presentation title' }).textContent).toBe(
      doc.deck.title,
    );
    expect(screen.getByText('All changes saved')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Slideshow/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(container.querySelector('[role="menubar"]'), 'the menus wait for their key').toBeNull();
    openMenu(container, 'file');
    const titles = [...document.querySelectorAll('[role="menubar"] [role="menuitem"]')].map(
      (el) => el.textContent,
    );
    /* the Extensions menu's rows are all parked, so the bar draws nine menus with the switch off
       (docs/FOCUS.md 3.1, 3.2); the ten are asserted behind the switch below */
    expect(titles).toEqual(
      MENUS.filter((menu) => menu.id !== 'extensions').map((menu) => menu.label),
    );
    const toolbar = container.querySelector('[data-control="toolbar"]') as HTMLElement;
    const controls = [...toolbar.querySelectorAll<HTMLElement>('[data-control^="toolbar."]')]
      .map((el) => el.dataset.control as string)
      .filter((id) =>
        [...TOOLBAR_HEAD, ...TOOLBAR_TAIL_DEFAULT].some((control) => control.control === id),
      );
    /* the focus round (docs/FOCUS.md 3.1, 3.3): a Later or parked control is drawn behind Tools >
       Advanced tools, so the default state lists the head and the default tail without them */
    expect(controls).toEqual(
      [...TOOLBAR_HEAD, ...TOOLBAR_TAIL_DEFAULT]
        .filter((control) => control.status !== 'later' && control.advanced !== true)
        .map((control) => control.control),
    );
    /* SPEC-3 5.3: Insert comment is live for an editor in Editing mode; Transition, a parked
       control, is absent while the switch is off (asserted behind the switch below) */
    const comment = toolbar.querySelector('[data-control="toolbar.insertComment"]') as HTMLElement;
    /* docs/archive/rounds/POLISH.md 2.6 item 66: with nothing selected the button waits for a selection */
    expect(comment.getAttribute('aria-disabled')).toBe('true');
    expect(toolbar.querySelector('[data-control="toolbar.transition"]')).toBeNull();
    /* the return round (docs/archive/rounds/RETURN.md 3.2): Paint format, Insert shape, Insert line, Theme and
       the Hide the menus chevron are back in the default view */
    for (const returned of [
      'toolbar.paintFormat',
      'toolbar.insertShape',
      'toolbar.insertLine',
      'toolbar.theme',
      'toolbar.hideMenus',
    ])
      expect(toolbar.querySelector(`[data-control="${returned}"]`), returned).not.toBeNull();
    /* the bottom bar left in the product round (docs/archive/rounds/PRODUCT.md section 2 rank 25): its side panel
       toggle sits in the title row's right cluster */
    expect(container.querySelector('[data-control="bottombar"]')).toBeNull();
    expect(container.querySelector('.ts-bottombar')).toBeNull();
    expect(container.querySelector('[data-control="title.sidePanel"]')).not.toBeNull();
    /* the grid view's buttons left with the bar; the View menu row stays behind the switch */
    expect(container.querySelector('[data-control="view.gridView"]')).toBeNull();
    expect(container.querySelector('[data-control="view.filmstripView"]')).toBeNull();
    expect(container.querySelector('.ts-rpanel')?.childElementCount).toBe(0);
    expect(container.querySelector('.pt-viewer')?.hasAttribute('data-advanced-tools')).toBe(false);
  });

  it('draws the Later controls and rows behind Tools > Advanced tools, remembered per browser (docs/FOCUS.md 3.1)', () => {
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ advancedTools: true }));
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    expect(container.querySelector('[role="menubar"]'), 'the menus wait for their key').toBeNull();
    openMenu(container, 'file');
    const titles = [...document.querySelectorAll('[role="menubar"] [role="menuitem"]')].map(
      (el) => el.textContent,
    );
    expect(titles).toEqual(MENUS.map((menu) => menu.label));
    const toolbar = container.querySelector('[data-control="toolbar"]') as HTMLElement;
    const controls = [...toolbar.querySelectorAll<HTMLElement>('[data-control^="toolbar."]')]
      .map((el) => el.dataset.control as string)
      .filter((id) =>
        [...TOOLBAR_HEAD, ...TOOLBAR_TAIL_DEFAULT].some((control) => control.control === id),
      );
    expect(controls).toEqual(
      [...TOOLBAR_HEAD, ...TOOLBAR_TAIL_DEFAULT].map((control) => control.control),
    );
    /* Transition is a parked control that opens Slide > Transition (HTML-SLIDES-DESIGN 2.5) */
    const transition = toolbar.querySelector('[data-control="toolbar.transition"]') as HTMLElement;
    expect(transition.getAttribute('aria-disabled')).toBeNull();
    expect(container.querySelector('.pt-viewer')?.hasAttribute('data-advanced-tools')).toBe(true);
    /* no bottom bar with the switch on either (rank 25); Grid view stays a View menu row */
    expect(container.querySelector('[data-control="bottombar"]')).toBeNull();
    /* SPEC-3 13.3: Email is present with Email collaborators as its Later row */
    const file = openMenu(container, 'file');
    const menu = screen.getByRole('menu', { name: 'File menu' });
    expect(menu.querySelector('[data-menu-item="file.email"]')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
    fireEvent.keyDown(menu, { key: 'Escape' });
    /* the switch is a check row of the Tools menu, checked while on */
    openMenu(container, 'tools');
    const tools = screen.getByRole('menu', { name: 'Tools menu' });
    const row = tools.querySelector('[data-menu-item="tools.advancedTools"]');
    expect(row?.getAttribute('role')).toBe('menuitemcheckbox');
    expect(row?.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(tools, { key: 'Escape' });
  });

  it('keeps every engineering word, action id and JSON pointer out of the text and the tooltips', () => {
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    for (const text of defaultViewText(container)) {
      expect(forbiddenWordsIn(text), text).toEqual([]);
      expect(ACTION_ID.test(text), `action id in "${text}"`).toBe(false);
      expect(POINTER.test(text), `pointer in "${text}"`).toBe(false);
    }
    for (const el of container.querySelectorAll('[title]'))
      expect(el, 'no native titles').toBeNull();
    expect(FORBIDDEN_DEFAULT_VIEW_WORDS.length).toBeGreaterThan(10);
  });

  it('opens the File menu, keeps its words clean, closes on Esc with the focus off the title (docs/archive/rounds/PRODUCT.md section 2 rank 29)', () => {
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    const file = openMenu(container, 'file');
    const menu = screen.getByRole('menu', { name: 'File menu' });
    /* docs/archive/rounds/POLISH.md 2.6 item 74: Make a copy draws as its one visible row, Entire presentation */
    expect(menu.querySelector('[data-menu-item="file.makeCopy.entire"]')).not.toBeNull();
    expect(menu.querySelector('[data-menu-item="file.makeCopy"]')).toBeNull();
    /* SPEC-3 13.3's Email row is Later, so it is absent while Tools > Advanced tools is off
       (docs/FOCUS.md 3.1; the test above asserts it behind the switch); Open returned to the
       default view in the return round (docs/archive/rounds/RETURN.md 2.17) */
    expect(menu.querySelector('[data-menu-item="file.open"]')).not.toBeNull();
    expect(menu.querySelector('[data-menu-item="file.email"]')).toBeNull();
    expect(menu.querySelector('[data-menu-item="file.move"]')).toBeNull();
    for (const text of defaultViewText(menu)) expect(forbiddenWordsIn(text), text).toEqual([]);
    for (const row of menu.querySelectorAll('[role^="menuitem"]')) {
      expect(row.getAttribute('data-tip')).toBeTruthy();
      expect(row.hasAttribute('title')).toBe(false);
    }
    expect(file.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'File menu' })).toBeNull();
    /* a menu the pointer opened returns the focus to the stage, not to its title, so no ring stays
       on the menu bar (rank 29; audit-seller 31); the harness has no stage, so the body takes it */
    expect(document.activeElement).not.toBe(file);
    expect(
      container.querySelector('[data-control="toolbar.menus"]')?.getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('runs File > Details from the menu and the dialog names the presentation', async () => {
    /* Details is parked (docs/FOCUS.md 3.2): the row runs behind the switch */
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ advancedTools: true }));
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    openMenu(container, 'file');
    fireEvent.click(document.querySelector('[data-menu-item="file.details"]') as HTMLElement);
    /* the dialogs load on first open (gslides-parity SPEC-4 0.44, lib/lazyDialog.ts) */
    const dialog = await screen.findByRole('dialog', { name: 'Details' });
    expect(dialog.querySelector('[data-control="dialog.details.title"]')?.textContent).toBe(
      doc.deck.title,
    );
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull();
  });

  it('a text block shows the core text tail with split list buttons; the button writes the first preset, the arrow opens the plate (docs/FOCUS.md 3.3, rank 9)', async () => {
    const { container } = render(
      <Harness input={input({ selection: { blockId: 'p1' } })} shell={shellState()} />,
    );
    const toolbar = container.querySelector('[data-control="toolbar"]') as HTMLElement;
    const ids = [...toolbar.querySelectorAll<HTMLElement>('[data-control^="toolbar."]')].map(
      (el) => el.dataset.control as string,
    );
    /* the parked controls of the text tail are absent (the fill and border controls, question 8
       of docs/archive/rounds/RETURN.md section 9), the core ones present with Highlight color back (RETURN.md
       2.11), Font disabled */
    for (const parked of [
      'toolbar.fillColor',
      'toolbar.borderColor',
      'toolbar.borderWeight',
      'toolbar.borderDash',
    ])
      expect(ids, parked).not.toContain(parked);
    for (const core of [
      'toolbar.font',
      'toolbar.fontSize',
      'toolbar.bold',
      'toolbar.italic',
      'toolbar.underline',
      'toolbar.textColor',
      'toolbar.highlightColor',
      'toolbar.insertLink',
      'toolbar.align',
      'toolbar.spacing',
      'toolbar.bulletedList',
      'toolbar.bulletedList.arrow',
      'toolbar.numberedList',
      'toolbar.numberedList.arrow',
      'toolbar.decreaseIndent',
      'toolbar.increaseIndent',
      'toolbar.clearFormatting',
      'toolbar.formatOptions',
    ])
      expect(ids, core).toContain(core);
    /* the Font dropdown is live (docs/archive/rounds/PRODUCT.md 4.2; B5a): a listbox trigger, not a disabled word */
    expect(
      toolbar.querySelector('[data-control="toolbar.font"]')?.getAttribute('aria-haspopup'),
    ).toBe('listbox');
    /* the button writes text.list with the first preset (audit-text rows 38 and 39 saw no write) */
    fireEvent.click(toolbar.querySelector('[data-control="toolbar.bulletedList"]') as HTMLElement);
    await flush();
    expect(dispatch).toHaveBeenCalledWith(
      'text.list',
      expect.objectContaining({
        slideId: SLIDE,
        blockId: 'p1',
        marker: 'bullet',
        preset: 'disc-circle-square',
      }),
    );
    fireEvent.click(toolbar.querySelector('[data-control="toolbar.numberedList"]') as HTMLElement);
    await flush();
    expect(dispatch).toHaveBeenCalledWith(
      'text.list',
      expect.objectContaining({ blockId: 'p1', marker: 'number', preset: 'digit-alpha-roman' }),
    );
    /* the arrow opens the preset plate and writes nothing */
    const calls = dispatch.mock.calls.length;
    fireEvent.click(
      toolbar.querySelector('[data-control="toolbar.bulletedList.arrow"]') as HTMLElement,
    );
    expect(document.querySelectorAll('[role="gridcell"]').length).toBeGreaterThan(0);
    expect(dispatch.mock.calls).toHaveLength(calls);
    fireEvent.keyDown(document.body, { key: 'Escape' });
  });

  it('a toolbar button never takes the focus on the pointer down, so a text session and its range survive the click (rank 10)', () => {
    const { container } = render(
      <Harness input={input({ selection: { blockId: 'p1' } })} shell={shellState()} />,
    );
    const italic = container.querySelector('[data-control="toolbar.italic"]') as HTMLElement;
    const probe = document.createElement('input');
    document.body.appendChild(probe);
    probe.focus();
    expect(document.activeElement).toBe(probe);
    /* fireEvent returns false when the default was prevented */
    expect(fireEvent.mouseDown(italic)).toBe(false);
    expect(document.activeElement).toBe(probe);
    expect(fireEvent.mouseDown(document.body)).toBe(true);
    probe.remove();
  });

  it('the Full screen chord and the Hide the menus chevron work with Advanced tools off since the return round (docs/archive/rounds/RETURN.md 2.16, 3.2)', () => {
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    expect(container.querySelector('[data-control="toolbar.hideMenus"]')).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true });
    expect(container.querySelector('[data-control="toolbar.showMenus"]')).not.toBeNull();
    expect(container.querySelector('.pt-viewer')?.classList.contains('is-compact')).toBe(true);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(container.querySelector('.pt-viewer')?.classList.contains('is-compact')).toBe(false);
  });

  it('Ctrl+Shift+F is compact mode and Esc restores; Cmd+/ opens the shortcuts dialog', async () => {
    /* Full screen is parked (docs/FOCUS.md 3.2): the chord and the row are asserted behind the switch */
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ advancedTools: true }));
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    fireEvent.keyDown(document.body, { key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true });
    expect(
      container.querySelector('.ts-title-row [data-control="toolbar.showMenus"]'),
    ).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(container.querySelector('[data-control="toolbar.showMenus"]')).toBeNull();
    fireEvent.keyDown(document.body, { key: '/', code: 'Slash', metaKey: true });
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeTruthy();
  });

  it('binds no bare letter: S shows the one time sentence, changes nothing, and stays quiet after', () => {
    vi.useFakeTimers();
    const shell = shellState();
    const { container } = render(<Harness input={input()} shell={shell} />);
    fireEvent.keyDown(document.body, { key: 's', code: 'KeyS' });
    expect(shell.setSidebar).not.toHaveBeenCalled();
    expect(container.querySelector('[data-control="snackbar"]')?.textContent).toContain(
      'S now hides the filmstrip from the View menu',
    );
    expect(JSON.parse(localStorage.getItem(RETIRED_KEYS_STORAGE) ?? '[]')).toEqual(['s']);
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    fireEvent.keyDown(document.body, { key: 's', code: 'KeyS' });
    expect(container.querySelector('[data-control="snackbar"]')?.textContent ?? '').toBe('');
    for (const key of ['g', 'b', 'd', 'e', 'p', 'f'])
      fireEvent.keyDown(document.body, { key, code: `Key${key.toUpperCase()}` });
    expect(shell.setMode).not.toHaveBeenCalled();
    expect(shell.setPresent).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('runs Google’s chords: Ctrl+M is New slide with the current layout after the current slide', async () => {
    render(<Harness input={input()} shell={shellState()} />);
    fireEvent.keyDown(document.body, { key: 'm', code: 'KeyM', ctrlKey: true });
    await act(async () => {
      await Promise.resolve();
    });
    expect(dispatch).toHaveBeenCalledWith(
      'slide.new',
      expect.objectContaining({ after: SLIDE, baseRevision: 412 }),
    );
  });

  it('Format options opens on the slide’s own options with nothing selected, and the title row toggle closes it', () => {
    /* the Theme button is parked (docs/FOCUS.md 3.3): asserted behind the switch */
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ advancedTools: true }));
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    openMenu(container, 'format');
    fireEvent.click(
      document.querySelector('[data-menu-item="format.formatOptions"]') as HTMLElement,
    );
    const panel = container.querySelector('[data-control="panel.formatOptions"]');
    expect(panel).not.toBeNull();
    for (const part of ['Theme', 'Background', 'Transition', 'Layout'])
      expect(panel?.textContent, part).toContain(part);
    const toggle = container.querySelector('[data-control="title.sidePanel"]') as HTMLElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(container.querySelector('[data-control="panel.formatOptions"]')).toBeNull();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    /* the toggle reopens the last panel */
    fireEvent.click(toggle);
    expect(container.querySelector('[data-control="panel.formatOptions"]')).not.toBeNull();
    fireEvent.click(toggle);
    /* the Theme button opens Themes with the two thumbnails */
    fireEvent.click(container.querySelector('[data-control="toolbar.theme"]') as HTMLElement);
    expect(container.querySelector('[data-control="panel.themes"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-control^="themes.gt."]')).toHaveLength(2);
  });

  it('the New slide arrow opens the layout grid and a tile runs slide.new with that layout', async () => {
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    fireEvent.click(
      container.querySelector('[data-control="toolbar.newSlide.arrow"]') as HTMLElement,
    );
    const grid = screen.getByRole('dialog', { name: 'New slide with layout' });
    /* Google's eleven first; the GT layouts open from the disclosure row (docs/archive/rounds/PRODUCT.md 3.4) */
    expect(grid.querySelectorAll('.ts-layout-tile')).toHaveLength(11);
    fireEvent.click(grid.querySelector('[data-control="layout.new.gt"]') as HTMLElement);
    /* twenty two since the product round: Title, subtitle and body joined the GT layouts (docs/archive/rounds/PRODUCT.md section 2 rank 2) */
    expect(grid.querySelectorAll('.ts-layout-tile')).toHaveLength(22);
    fireEvent.click(grid.querySelector('[data-layout="big-number"]') as HTMLElement);
    await act(async () => {
      await Promise.resolve();
    });
    expect(dispatch).toHaveBeenCalledWith(
      'slide.new',
      expect.objectContaining({ layout: 'big-number', after: SLIDE }),
    );
    expect(screen.queryByRole('dialog', { name: 'New slide with layout' })).toBeNull();
  });
});

// The Insert menu, compact mode and the title row after the verifier's pass (VERIFICATION 9.3 to
// 9.7): every Insert row acts, Full screen hides the bars, the title field keeps what is typed,
// and the title row's Last edit and Show all comments carry the audit's hook.
describe('the Insert menu, compact mode and the title row', () => {
  it('Insert > Text box arms the draw tool; without one it writes a text box as an object centred on the sheet', async () => {
    const onDrawTool = vi.fn();
    const first = render(<Harness input={input({ onDrawTool })} shell={shellState()} />);
    clickMenuPath(first.container, 'insert', 'insert.textBox');
    expect(onDrawTool).toHaveBeenCalledWith({ kind: 'text' });
    expect(dispatch).not.toHaveBeenCalled();
    /* docs/FOCUS.md section 4 under the orchestrator's ruling (1), cycle 2 (build/b3.md R14) took
       Insert > Shape and Insert > Line out of the default view whole, with the two toolbar
       buttons; the return round brought them back (docs/archive/rounds/RETURN.md 2.2, 2.3, 3.2), so the Insert
       menu lists them beside the seller's rows with the switch off, and the parked kinds (the
       galleries, Rule, Curve, Polyline, Scribble) stay behind the switch */
    clickMenuPath(first.container, 'insert');
    for (const kept of [
      'insert.newSlide',
      'insert.textBox',
      'insert.image',
      'insert.link',
      'insert.shape',
      'insert.line',
      'insert.table',
      'insert.chart',
      'insert.diagram',
      'insert.wordArt',
    ])
      expect(document.querySelector(`[data-menu-item="${kept}"]`), kept).not.toBeNull();
    for (const parked of ['insert.specialCharacters', 'insert.icon'])
      expect(document.querySelector(`[data-menu-item="${parked}"]`), parked).toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    for (const control of ['toolbar.insertShape', 'toolbar.insertLine'])
      expect(first.container.querySelector(`[data-control="${control}"]`), control).not.toBeNull();
    cleanup();
    /* with the switch on the two menus and the two buttons are back: the Shapes row lists the
       three named rows (docs/FOCUS.md section 4; the matrix row `shapes.insert.named-rows` is
       driven with the switch on while the feature is parked, VERIFICATION.md C2-F11), the gallery
       plate is its own row All shapes (SPEC-2 4.1), Insert > Line lists Line, Arrow and the
       parked kinds */
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ advancedTools: true }));
    const gallery = render(<Harness input={input({ onDrawTool })} shell={shellState()} />);
    for (const control of ['toolbar.insertShape', 'toolbar.insertLine'])
      expect(
        gallery.container.querySelector(`[data-control="${control}"]`),
        control,
      ).not.toBeNull();
    clickMenuPath(gallery.container, 'insert', 'insert.shape');
    expect(
      [...document.querySelectorAll('[data-menu-item^="insert.shape.shapes."]')].map((el) =>
        el.getAttribute('data-menu-item'),
      ),
    ).toEqual([
      'insert.shape.shapes.rectangle',
      'insert.shape.shapes.rounded',
      'insert.shape.shapes.ellipse',
    ]);
    expect(document.querySelector('[data-control^="insert.shape.shapes.pick."]')).toBeNull();
    fireEvent.click(
      document.querySelector('[data-menu-item="insert.shape.shapes.rounded"]') as HTMLElement,
    );
    expect(onDrawTool).toHaveBeenLastCalledWith({ kind: 'shape', shape: 'rounded' });
    clickMenuPath(gallery.container, 'insert', 'insert.shape', 'insert.shape.gallery');
    const ellipse = document.querySelector('[data-control="insert.shape.gallery.pick.ellipse"]');
    expect(ellipse).not.toBeNull();
    fireEvent.click(ellipse as HTMLElement);
    expect(onDrawTool).toHaveBeenLastCalledWith({ kind: 'shape', shape: 'ellipse' });
    /* the toolbar Shape button is a split like Image and Line (docs/archive/rounds/POLISH.md 2.6 item 74): the
       button arms the rectangle tool and its arrow lists the named rows first, then the gallery
       rows */
    fireEvent.click(
      gallery.container.querySelector('[data-control="toolbar.insertShape"]') as HTMLElement,
    );
    expect(onDrawTool).toHaveBeenLastCalledWith({ kind: 'shape', shape: 'rectangle' });
    fireEvent.click(
      gallery.container.querySelector('[data-control="toolbar.insertShape.arrow"]') as HTMLElement,
    );
    expect(
      [...document.querySelectorAll('#ts-menu-toolbar\\.insertShape\\.arrow [data-menu-item]')].map(
        (el) => el.getAttribute('data-menu-item'),
      ),
    ).toEqual([
      'insert.shape.shapes.rectangle',
      'insert.shape.shapes.rounded',
      'insert.shape.shapes.ellipse',
      'insert.shape.gallery',
      'insert.shape.arrows',
      'insert.shape.callouts',
      'insert.shape.equation',
    ]);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    clickMenuPath(gallery.container, 'insert', 'insert.line');
    expect(
      [...document.querySelectorAll('[data-menu-item^="insert.line."]')]
        .map((el) => el.getAttribute('data-menu-item'))
        .slice(0, 2),
    ).toEqual(['insert.line.line', 'insert.line.arrow']);
    fireEvent.click(document.querySelector('[data-menu-item="insert.line.arrow"]') as HTMLElement);
    expect(onDrawTool).toHaveBeenLastCalledWith({ kind: 'line', line: 'arrow' });
    clickMenuPath(gallery.container, 'insert', 'insert.line', 'insert.line.rule');
    expect(onDrawTool).toHaveBeenLastCalledWith({ kind: 'line', line: 'rule' });
    cleanup();
    localStorage.clear();
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    clickMenuPath(container, 'insert', 'insert.textBox');
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(1);
    const [action, written] = dispatch.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(action).toBe('block.insert');
    expect(written.slideId).toBe(SLIDE);
    expect(written.slot).toBe('main');
    expect((written.block as Block).type).toBe('text');
    expect((written.block as Block).pos).toBeDefined();
    expect(container.querySelector('[data-control="snackbar"]')?.textContent ?? '').toBe('');
  });

  it('Insert > Table opens the hover grid inside the menu; a cell writes a table of that size with a header row (SPEC-2 0.26)', async () => {
    /* Insert > Table is parked (docs/FOCUS.md 3.2): the plate is asserted behind the switch */
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ advancedTools: true }));
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    clickMenuPath(container, 'insert', 'insert.table');
    /* the plate is the Table row's submenu, not a dialog */
    expect(screen.queryByRole('dialog', { name: 'Table' })).toBeNull();
    const plate = screen.getByRole('menu', { name: 'Table' });
    const grid = plate.querySelector('[data-control="insert.table.grid"]') as HTMLElement;
    expect(grid.getAttribute('role')).toBe('grid');
    expect(plate.querySelectorAll('[data-control^="insert.table.pick."]')).toHaveLength(400);
    const cell = plate.querySelector('[data-control="insert.table.pick.2x3"]') as HTMLElement;
    fireEvent.mouseEnter(cell);
    /* Google's caption: a plain x */
    expect(plate.querySelector('[data-control="insert.table.size"]')?.textContent).toBe('2 x 3');
    expect(plate.querySelectorAll('.ts-tablegrid-cell.is-in')).toHaveLength(6);
    fireEvent.click(cell);
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(1);
    const [action, written] = dispatch.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(action).toBe('block.insert');
    expect(written.slideId).toBe(SLIDE);
    const block = written.block as TableBlock;
    expect(block.type).toBe('table');
    expect(block.columns).toHaveLength(2);
    expect(block.rows).toHaveLength(3);
    expect(block.rows[0]?.header).toBe(true);
    /* the pick closes the menu */
    expect(screen.queryByRole('menu', { name: 'Table' })).toBeNull();
    /* the arrow keys move the highlight and Enter inserts the pointed size */
    clickMenuPath(container, 'insert', 'insert.table');
    const again = screen.getByRole('menu', { name: 'Table' });
    const grid2 = again.querySelector('[data-control="insert.table.grid"]') as HTMLElement;
    fireEvent.keyDown(grid2, { key: 'ArrowRight' });
    fireEvent.keyDown(grid2, { key: 'ArrowRight' });
    fireEvent.keyDown(grid2, { key: 'ArrowDown' });
    expect(again.querySelector('[data-control="insert.table.size"]')?.textContent).toBe('3 x 2');
    fireEvent.keyDown(grid2, { key: 'Enter' });
    await flush();
    const [, second] = dispatch.mock.calls[1] as unknown as [string, Record<string, unknown>];
    expect((second.block as TableBlock).columns).toHaveLength(3);
    expect((second.block as TableBlock).rows).toHaveLength(2);
  });

  it('Insert > Icon opens the symbol picker; a symbol writes an icon block of that name', async () => {
    /* Insert > Icon is parked (docs/FOCUS.md 3.2): asserted behind the switch */
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ advancedTools: true }));
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    clickMenuPath(container, 'insert', 'insert.icon');
    const dialog = await screen.findByRole('dialog', { name: 'Icon' });
    /* the picker is embedded: one dialog, the host's close button, the symbols with pick ids */
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(dialog.querySelector('[data-control="dialog.insertIcon.filter"]')).not.toBeNull();
    const symbol = dialog.querySelector(
      '[data-control="dialog.insertIcon.pick.check-circle"]',
    ) as HTMLElement;
    fireEvent.click(symbol);
    await flush();
    expect(dispatch).toHaveBeenCalledWith(
      'block.insert',
      expect.objectContaining({
        slideId: SLIDE,
        block: expect.objectContaining({ type: 'icon', name: 'check-circle' }),
      }),
    );
    expect(screen.queryByRole('dialog', { name: 'Icon' })).toBeNull();
  });

  it('Insert > Shader opens the gallery; a card writes a material block with the entry’s featured preset', async () => {
    /* the features round, ship two (docs/archive/rounds/FEATURES.md 5.4): Insert > Shader is in the default view */
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    clickMenuPath(container, 'insert', 'insert.shader');
    const dialog = await screen.findByRole('dialog', { name: 'Animated pattern' });
    const cards = dialog.querySelectorAll<HTMLElement>('[data-control^="dialog.shader.tile."]');
    expect(cards.length).toBeGreaterThan(0);
    const first = cards[0] as HTMLElement;
    expect(first.dataset.material).toBe('paper:liquid-metal');
    fireEvent.click(first);
    await flush();
    expect(dispatch).toHaveBeenCalledWith(
      'block.insert',
      expect.objectContaining({
        slideId: SLIDE,
        block: expect.objectContaining({
          type: 'material',
          materialId: 'paper:liquid-metal',
          preset: 'diamond',
        }),
      }),
    );
    expect(screen.queryByRole('dialog', { name: 'Animated pattern' })).toBeNull();
  });

  it('Insert > Image > Upload from computer opens the file picker on the current slide; without one it says so', () => {
    const uploadPicture = vi.fn();
    const first = render(<Harness input={input({ uploadPicture })} shell={shellState()} />);
    clickMenuPath(first.container, 'insert', 'insert.image', 'insert.image.upload');
    expect(uploadPicture).toHaveBeenCalledWith({ kind: 'insert', slideId: SLIDE });
    expect(dispatch).not.toHaveBeenCalled();
    cleanup();
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    clickMenuPath(container, 'insert', 'insert.image', 'insert.image.upload');
    expect(dispatch).not.toHaveBeenCalled();
    expect(container.querySelector('[data-control="snackbar"]')?.textContent).toContain(
      SNACKBARS.noFilePicker,
    );
  });

  it('View > Full screen puts is-compact on the root and the shell’s CSS hides the menu bar and the toolbar; Esc restores', () => {
    withShellCss();
    /* View > Full screen is parked (docs/FOCUS.md 3.2): asserted behind the switch */
    localStorage.setItem(SETTINGS_STORAGE, JSON.stringify({ advancedTools: true }));
    /* Customize > Menus > In a row, so the bar stands to be hidden */
    setLook({ menus: 'row' });
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    const root = container.querySelector('.pt-viewer') as HTMLElement;
    const menubar = container.querySelector('.ts-menubar') as HTMLElement;
    const toolbar = container.querySelector('.ts-toolbar') as HTMLElement;
    expect(menubar).not.toBeNull();
    expect(getComputedStyle(menubar).display).not.toBe('none');
    clickMenuPath(container, 'view', 'view.fullScreen');
    expect(root.classList.contains('is-compact')).toBe(true);
    expect(getComputedStyle(menubar).display).toBe('none');
    expect(getComputedStyle(toolbar).display).toBe('none');
    expect(container.querySelector('[data-control="toolbar.showMenus"]')).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(root.classList.contains('is-compact')).toBe(false);
    expect(getComputedStyle(menubar).display).not.toBe('none');
    /* the key does the same */
    fireEvent.keyDown(document.body, { key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true });
    expect(root.classList.contains('is-compact')).toBe(true);
    expect(getComputedStyle(toolbar).display).toBe('none');
    fireEvent.click(container.querySelector('[data-control="toolbar.showMenus"]') as HTMLElement);
    expect(root.classList.contains('is-compact')).toBe(false);
  });

  it('the title field selects the name once on open and keeps every typed character', () => {
    render(<Harness input={input()} shell={shellState()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Presentation title' }));
    const field = screen.getByRole('textbox', { name: 'Presentation title' }) as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, doc.deck.title.length]);
    /* typing replaces the selection once; the re-render must not select the field again */
    fireEvent.change(field, { target: { value: 'A' } });
    expect(field.value).toBe('A');
    expect(field.selectionStart).toBe(field.selectionEnd);
    fireEvent.change(field, { target: { value: 'Au' } });
    fireEvent.change(field, { target: { value: 'Audit renamed' } });
    expect(field.value).toBe('Audit renamed');
    expect(field.selectionStart).toBe(field.selectionEnd);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(dispatch).toHaveBeenCalledWith('deck.rename', {
      name: 'Audit renamed',
      baseRevision: 412,
    });
  });

  it('Last edit and Show all comments carry the menu item hook of SPEC 14.4', () => {
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    const row = container.querySelector('[data-control="title.row"]') as HTMLElement;
    const lastEdit = row.querySelector('[data-menu-item="title.lastEdit"]') as HTMLElement;
    expect(lastEdit).not.toBeNull();
    expect(lastEdit.getAttribute('data-control')).toBe('deck.lastEdit');
    fireEvent.click(lastEdit);
    expect(container.querySelector('[data-control="panel.versionHistory"]')).not.toBeNull();
    /* SPEC-3 5.3, 13.1: Show all comments is live and opens the Comments panel */
    const comments = row.querySelector('[data-menu-item="title.comments"]') as HTMLElement;
    expect(comments).not.toBeNull();
    expect(comments.getAttribute('aria-disabled')).toBeNull();
    expect(comments.hasAttribute('disabled')).toBe(false);
    fireEvent.click(comments);
    expect(container.querySelector('[data-control="panel.comments"]')).not.toBeNull();
  });
});

// Panel switches (the Glyphfield port, PLAN.md wave 2 item 7, from Glyphfield's tool switch): a
// lazy panel opens in a transition, so the panel shown stays until the new module is ready and
// the right column never shows an empty frame. The Diagram panel is the first lazy panel any test
// of this file draws, so its module is still loading when the row is clicked.
describe('panel switches', () => {
  it('keeps the Comments panel while the Diagram panel loads, then shows the Diagram panel in its place', async () => {
    const { container } = render(<Harness input={input()} shell={shellState()} />);
    const row = container.querySelector('[data-control="title.row"]') as HTMLElement;
    fireEvent.click(row.querySelector('[data-menu-item="title.comments"]') as HTMLElement);
    const panel = (id: string) => container.querySelector(`[data-control="panel.${id}"]`);
    expect(panel('comments')).not.toBeNull();
    clickMenuPath(container, 'insert', 'insert.diagram');
    /* the module is not ready yet: the column keeps what it showed */
    expect(panel('comments')).not.toBeNull();
    expect(panel('diagram')).toBeNull();
    await waitFor(() => expect(panel('diagram')).not.toBeNull(), { timeout: 15_000 });
    expect(panel('comments')).toBeNull();
  }, 30_000);
});
