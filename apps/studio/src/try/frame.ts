/**
 * The frame's side of the protocol of components/site/try-frame.ts (docs/SITE.md C.11): which
 * window frames /try, and where a navigation away from /try goes.
 */
export {
  TRY_READY,
  TRY_THEMED,
  isTryChapter,
  isTryPress,
  isTryTheme,
  isTryVisible,
} from '../components/site/try-frame';
export type { TryPressed } from '../components/site/try-frame';

/** The window above a framed /try, or null when it stands alone or the parent is another origin. */
export function framingWindow(win: Window): Window | null {
  if (win.parent === win) return null;
  try {
    return win.parent.location.origin === win.location.origin ? win.parent : null;
  } catch {
    return null;
  }
}

/** The window a navigation away from /try goes to: the page around the frame, else this one. */
export function topWindow(win: Window): Window {
  return framingWindow(win) ?? win;
}

/** Whether a click is a plain primary click: no modifier, so it opens no new tab or window. */
function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * The /try page's link guard (TryPage registers it on the window, in the capture phase): a click
 * on a link away from /try loads a new document, in the window around the frame or, on a /try
 * that stands alone, in this one. The tab backend is bound for the document (editor/backend.ts),
 * so a navigation in place would carry it into the editor of /edit or /new. The router's `Link`
 * listens on the document, so the window's capture listener takes the click first and the router
 * never sees it. The editor's other navigations already leave through the backend's `openPage`
 * (EditorRoot `go`), and the App Router asks for no leave prompt on unload, so a reload or a
 * closed tab stays quiet (docs/SITE.md D3: the hero has nothing to save).
 */
export function tryLinkGuard(win: Window): (event: MouseEvent) => void {
  return (event) => {
    if (event.defaultPrevented || !isPlainClick(event)) return;
    const target = event.target as { closest?: (selector: string) => Element | null } | null;
    const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null | undefined;
    if (!anchor || anchor.hasAttribute('download')) return;
    const frame = anchor.getAttribute('target');
    if (frame !== null && frame !== '' && frame !== '_self') return;
    const url = new URL(anchor.getAttribute('href') ?? '', win.location.href);
    if (url.origin !== win.location.origin || url.pathname === '/try') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    topWindow(win).location.assign(`${url.pathname}${url.search}`);
  };
}
