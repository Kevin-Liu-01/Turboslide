/**
 * A docs article's body as static HTML (hardening HR-PC#5, PERF-11; docs/REBUILD.md 4.3 item 12).
 * The page renders the body from its compiled MDX as server components (components/docs/mdx.tsx),
 * so the browser runs none of them, and the body's controls run from one click and one key
 * handler on the body's element (DocsBody.tsx): Copy on a code block and the tabs of a Tabs block.
 * A table that scrolls becomes a region Tab reaches (`watchTables`). A link to another docs page
 * is Next's `Link` (PathLink.tsx), which moves between pages on its own.
 */

/** The code a block's Copy writes: its lines as written, without the drawn prompt. */
function codeText(block: Element): string {
  const code = block.querySelector('pre code');
  if (code === null) return '';
  const lines = [...code.querySelectorAll('.ts-docs-ln')];
  if (lines.length === 0) return (code.textContent ?? '').replace(/\n$/, '');
  return lines.map((line) => (line.textContent === '\u00a0' ? '' : line.textContent)).join('\n');
}

async function copyCode(button: HTMLElement): Promise<void> {
  const swap = button.querySelector<HTMLElement>('.ts-docs-swap');
  const block = button.closest('.ts-docs-code');
  if (block === null) return;
  try {
    await navigator.clipboard.writeText(codeText(block));
    swap?.setAttribute('data-state', 'copied');
  } catch {
    swap?.setAttribute('data-state', 'failed');
  }
  window.setTimeout(() => swap?.setAttribute('data-state', 'idle'), 2000);
}

/** Selects the tab at `index` of a Tabs block (wrapping), and focuses it when asked. */
function selectTab(tabs: Element, index: number, focus: boolean): void {
  const buttons = [
    ...tabs.querySelectorAll<HTMLButtonElement>(':scope > [role="tablist"] > [role="tab"]'),
  ];
  const panels = [...tabs.querySelectorAll<HTMLElement>(':scope > [role="tabpanel"]')];
  if (buttons.length === 0) return;
  const at = (index + buttons.length) % buttons.length;
  buttons.forEach((button, n) => {
    button.setAttribute('aria-selected', String(n === at));
    button.tabIndex = n === at ? 0 : -1;
  });
  panels.forEach((panel, n) => {
    panel.hidden = n !== at;
  });
  if (focus) buttons[at]?.focus();
}

/** The index of a tab among its list's tabs. */
function tabIndex(tab: Element): number {
  const list = tab.parentElement;
  return list === null ? -1 : [...list.children].indexOf(tab);
}

/**
 * The body's click handler: Copy on a code block, or a tab of a Tabs block. Every other click,
 * a link's included, keeps its own behaviour.
 */
export function onBodyClick(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  if (target === null) return;
  const copy = target.closest<HTMLElement>('[data-control="docs.code.copy"]');
  if (copy !== null) {
    void copyCode(copy);
    return;
  }
  const tab = target.closest('.ts-docs-tabs [role="tab"]');
  const tabs = tab?.closest('.ts-docs-tabs');
  if (tab !== null && tab !== undefined && tabs !== null && tabs !== undefined)
    selectTab(tabs, tabIndex(tab), false);
}

/** A docs table's scroll box (mdx.tsx `Table`), which carries the table's name in `data-label`. */
const TABLE_SELECTOR = '.ts-docs-table';

/**
 * A table wider than its column, one that scrolls, is a region that Tab reaches, named by its
 * columns, so the keyboard scrolls it too; a table that fits is neither, so a reference page's
 * 43 tables are not 43 Tab stops and 43 landmarks of one name.
 */
export function markTable(box: HTMLElement): void {
  if (box.scrollWidth > box.clientWidth) {
    box.setAttribute('role', 'region');
    box.setAttribute('tabindex', '0');
    box.setAttribute('aria-label', box.dataset.label ?? 'Table');
    return;
  }
  box.removeAttribute('role');
  box.removeAttribute('tabindex');
  box.removeAttribute('aria-label');
}

/**
 * Marks each table of a body (`markTable`) and marks it again whenever its box or the table
 * changes size: a window resize, a font that loads. Returns the function that stops watching.
 */
export function watchTables(body: Element): () => void {
  const boxes = [...body.querySelectorAll<HTMLElement>(TABLE_SELECTOR)];
  if (typeof ResizeObserver === 'undefined') {
    boxes.forEach(markTable);
    return () => {};
  }
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const box = entry.target.closest<HTMLElement>(TABLE_SELECTOR);
      if (box !== null) markTable(box);
    }
  });
  for (const box of boxes) {
    observer.observe(box);
    const table = box.querySelector('table');
    if (table !== null) observer.observe(table);
  }
  return () => observer.disconnect();
}

/** The body's key handler: the arrow keys move between the tabs of a Tabs block. */
export function onBodyKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  const tab = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
  const tabs = tab?.closest('.ts-docs-tabs');
  if (tab === null || tab === undefined || tabs === null || tabs === undefined) return;
  event.preventDefault();
  selectTab(tabs, tabIndex(tab) + (event.key === 'ArrowRight' ? 1 : -1), true);
}
