// @vitest-environment jsdom
import { createElement } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DOCS_COMPONENTS } from './mdx';
import { markTable, onBodyClick, onBodyKeyDown, watchTables } from './static-body';

// A docs table (mdx.tsx Table, static-body.ts watchTables; post-merge review): every table was a
// region with tabindex 0, so /docs/reference/block at 1440 px had 43 Tab stops that scroll
// nothing and 43 landmarks of one name. The server writes the table's name in `data-label`, and
// the browser makes a table a region that Tab reaches only while it is wider than its box.

const Table = DOCS_COMPONENTS.table as ComponentType<{ children?: ReactNode }>;
const Th = DOCS_COMPONENTS.th as ComponentType<{ children?: ReactNode }>;

const html = renderToStaticMarkup(
  createElement(
    Table,
    null,
    createElement(
      'thead',
      null,
      createElement('tr', null, createElement(Th, null, 'Field'), createElement(Th, null, 'Type')),
    ),
  ),
);

/** A table's box in the page, `scrollWidth` wide in a box `clientWidth` wide. */
function tableBox(scrollWidth: number, clientWidth: number): HTMLElement {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const box = holder.querySelector<HTMLElement>('.ts-docs-table')!;
  Object.defineProperty(box, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(box, 'clientWidth', { configurable: true, value: clientWidth });
  return box;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a docs table', () => {
  it('is drawn by the server as a plain box carrying its name', () => {
    expect(html).toContain('data-label="Table with the columns Field and Type"');
    expect(html).not.toContain('role=');
    expect(html).not.toContain('tabindex');
    expect(html).not.toContain('aria-label');
  });

  it('is a named region that Tab reaches while it scrolls, and plain while it fits', () => {
    const box = tableBox(720, 358);
    markTable(box);
    expect(box.getAttribute('role')).toBe('region');
    expect(box.getAttribute('tabindex')).toBe('0');
    expect(box.getAttribute('aria-label')).toBe('Table with the columns Field and Type');
    Object.defineProperty(box, 'clientWidth', { configurable: true, value: 720 });
    markTable(box);
    expect(box.hasAttribute('role')).toBe(false);
    expect(box.hasAttribute('tabindex')).toBe(false);
    expect(box.hasAttribute('aria-label')).toBe(false);
  });

  it('is marked again whenever its box or the table changes size', () => {
    let notify: (targets: Element[]) => void = () => {};
    const observed: Element[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: { target: Element }[]) => void) {
          notify = (targets) => callback(targets.map((target) => ({ target })));
        }
        observe(target: Element) {
          observed.push(target);
        }
        disconnect = disconnect;
      },
    );
    const box = tableBox(720, 720);
    const article = box.parentElement!;
    const stop = watchTables(article);
    expect(observed).toEqual([box, box.querySelector('table')]);
    notify([box]);
    expect(box.hasAttribute('role')).toBe(false);
    Object.defineProperty(box, 'clientWidth', { configurable: true, value: 358 });
    notify([box.querySelector('table')!]);
    expect(box.getAttribute('role')).toBe('region');
    stop();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});

// The body's controls (static-body.ts; docs/REBUILD.md 4.3 item 12): the page draws the code blocks
// and the tabs as server components with no state, and the body's two handlers drive them, so the
// markup mdx.tsx writes must be the markup the handlers read.

const Pre = DOCS_COMPONENTS.pre as ComponentType<{ children?: ReactNode }>;
const Code = DOCS_COMPONENTS.code as ComponentType<{ className?: string; children?: ReactNode }>;
const Tabs = DOCS_COMPONENTS['Tabs'] as ComponentType<{ children?: ReactNode }>;
const Tab = DOCS_COMPONENTS['Tab'] as ComponentType<{ title: string; children?: ReactNode }>;

/** A body element holding the server's markup of `element`, in the document. */
function body(element: ReturnType<typeof createElement>): HTMLElement {
  const holder = document.createElement('div');
  holder.innerHTML = renderToStaticMarkup(element);
  document.body.replaceChildren(holder);
  return holder;
}

describe('a code block', () => {
  it('copies its lines as written, without the drawn prompt, and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const holder = body(
      createElement(
        Pre,
        null,
        createElement(
          Code,
          { className: 'language-sh' },
          'turboslide render \\\n  --out x\n\nls\n',
        ),
      ),
    );
    const copy = holder.querySelector<HTMLElement>('[data-control="docs.code.copy"]')!;
    expect(holder.querySelector('[data-language="sh"]')).not.toBeNull();
    onBodyClick({ target: copy } as unknown as MouseEvent);
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith('turboslide render \\\n  --out x\n\nls');
    await vi.waitFor(() =>
      expect(copy.querySelector('.ts-docs-swap')?.getAttribute('data-state')).toBe('copied'),
    );
  });
});

describe('a Tabs block', () => {
  const tabs = () =>
    body(
      createElement(
        Tabs,
        null,
        createElement(Tab, { title: 'Pictures' }, 'one'),
        createElement(Tab, { title: 'Editable text' }, 'two'),
      ),
    );
  const state = (holder: HTMLElement) => ({
    selected: [...holder.querySelectorAll('[role="tab"]')].map((tab) =>
      tab.getAttribute('aria-selected'),
    ),
    hidden: [...holder.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map(
      (panel) => panel.hidden,
    ),
  });

  it('is drawn with its first tab selected', () => {
    expect(state(tabs())).toEqual({ selected: ['true', 'false'], hidden: [false, true] });
  });

  it('selects a tab on a click and moves with the arrow keys, wrapping', () => {
    const holder = tabs();
    const [first, second] = [...holder.querySelectorAll<HTMLElement>('[role="tab"]')];
    onBodyClick({ target: second } as unknown as MouseEvent);
    expect(state(holder)).toEqual({ selected: ['false', 'true'], hidden: [true, false] });
    const key = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
    Object.defineProperty(key, 'target', { value: second });
    onBodyKeyDown(key);
    expect(state(holder)).toEqual({ selected: ['true', 'false'], hidden: [false, true] });
    expect(document.activeElement).toBe(first);
    expect(key.defaultPrevented).toBe(true);
  });
});
