import { describe, expect, it, vi } from 'vitest';

import { tryLinkGuard } from './frame';

// The /try page's link guard (TryPage registers it on the window): a click on a link away from
// /try loads a new document, in the window around the frame or in a /try that stands alone, so
// the tab backend never reaches another editor (docs/SITE.md D3, D10).

const ORIGIN = 'https://www.turboslide.com';

type Parent = { location: { origin: string; assign: (path: string) => void } };

/** A /try window framed by `parent`, or standing alone when `parent` is null. */
function tryWindow(parent: Parent | null, assign = vi.fn()): Window {
  const win: { location: { origin: string; href: string; assign: unknown }; parent?: unknown } = {
    location: { origin: ORIGIN, href: `${ORIGIN}/try?frame=1`, assign },
  };
  win.parent = parent ?? win;
  return win as unknown as Window;
}

type Click = MouseEvent & { prevented: boolean; stopped: boolean };

/** A click on an anchor with `attributes`, plain unless `init` names a button or a modifier. */
function clickOn(attributes: Record<string, string>, init: Partial<MouseEvent> = {}): Click {
  const anchor = {
    getAttribute: (name: string) => attributes[name] ?? null,
    hasAttribute: (name: string) => name in attributes,
  };
  const event = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    prevented: false,
    stopped: false,
    target: { closest: (selector: string) => (selector === 'a[href]' ? anchor : null) },
    preventDefault() {
      this.prevented = true;
    },
    stopImmediatePropagation() {
      this.stopped = true;
    },
    ...init,
  };
  return event as unknown as Click;
}

describe('tryLinkGuard', () => {
  it('loads a link away from /try in the window around the frame', () => {
    const assign = vi.fn();
    const guard = tryLinkGuard(tryWindow({ location: { origin: ORIGIN, assign } }));
    const away = clickOn({ href: '/docs?a=1' });
    guard(away);
    expect(away.prevented && away.stopped).toBe(true);
    expect(assign).toHaveBeenCalledWith('/docs?a=1');
    const stay = clickOn({ href: '/try?mode=grid' });
    guard(stay);
    expect(stay.prevented).toBe(false);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('loads a link away from a /try that stands alone as a new document', () => {
    const assign = vi.fn();
    const guard = tryLinkGuard(tryWindow(null, assign));
    guard(clickOn({ href: '/edit/fixture' }));
    expect(assign).toHaveBeenCalledWith('/edit/fixture');
  });

  it('leaves a new tab, a download, another origin and a handled click to the browser', () => {
    const assign = vi.fn();
    const guard = tryLinkGuard(tryWindow(null, assign));
    const clicks = [
      clickOn({ href: '/decks' }, { metaKey: true }),
      clickOn({ href: '/decks' }, { button: 1 }),
      clickOn({ href: '/decks', target: '_blank' }),
      clickOn({ href: '/api/x', download: '' }),
      clickOn({ href: 'https://example.com/' }),
      clickOn({ href: '/decks' }, { defaultPrevented: true }),
    ];
    for (const click of clicks) guard(click);
    expect(clicks.some((click) => click.prevented)).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });
});
