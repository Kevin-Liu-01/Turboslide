// One placement for every floating plate of the editor and the pages (docs/DESIGN.md 2.4,
// decision C3), on `@floating-ui/dom` 1.8.0: `computePosition` with `strategy: 'fixed'`, `offset`,
// `flip`, `shift` 8 px from the viewport edge (the margin the three old functions used), `size`
// for a menu's maximum height, and `autoUpdate` while the plate is open, so a plate follows an
// anchor that scrolls with its panel and stays inside a window that resizes. It replaces
// `placeMenu` (Menu.tsx), the tooltip's `place` (Tooltip.tsx) and `anchoredAt`
// (pickers/ColorPlate.tsx), which computed once at open (research-type 4.1); their rules are its
// options: below the anchor and flipped above when the window ends first (a menu, a picker, the
// tooltip centred), to the right of a parent row and flipped to its left (a submenu, with the phone
// rule of `placeMenu`: under its row, indented, when neither side has room under 720 px), and at
// the pointer flipped left and up (a context menu). /home keeps its own placement script: its live
// core has no room for this module (DESIGN.md 2.4). CSS anchor positioning replaces it once the
// browser floor drops Safari 18 and older (DESIGN.md question 12).
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import type { Middleware, Placement, VirtualElement } from '@floating-ui/dom';

/** The distance a plate keeps from every viewport edge (Menu.tsx, Tooltip.tsx, ColorPlate.tsx). */
export const VIEWPORT_MARGIN = 8;
/** Under this width a submenu with no room on either side drops under its row (Menu.tsx 163 to 172). */
export const PHONE_WIDTH = 720;
/** A submenu overlaps its parent plate by this much on both axes (Menu.tsx SUBMENU_OVERLAP). */
export const SUBMENU_OVERLAP = 4;
/** A submenu under its row on a phone is indented by this much (Menu.tsx SUBMENU_INDENT). */
export const SUBMENU_INDENT = 16;
/** The shortest maximum height `fit` writes, so a plate in a short window still shows rows. */
export const MIN_FIT_HEIGHT = 56;

/** Where a plate goes: under the anchor, beside a parent row, or at a pointer. */
export type PlaceSide = 'below' | 'right' | 'point';
/** How a plate under its anchor lines up with it. */
export type PlaceAlign = 'start' | 'center' | 'end';
/** Where the plate ended up, written to the plate as `data-place`. */
export type PlacedSide = 'below' | 'above' | 'right' | 'left' | 'under-row';

export type PlaceOptions = {
  /** below the anchor (menus, pickers, the tooltip), beside a parent row (a submenu), at a pointer */
  side?: PlaceSide;
  /** for `below`: the anchor's left edge, its centre (the tooltip) or its right edge */
  align?: PlaceAlign;
  /** the gap between the anchor and the plate in px: 2 for a menu, 6 for the tooltip */
  gap?: number;
  /** the distance kept from the viewport's edges, 8 px when absent */
  margin?: number;
  /** writes the plate's max-height from the room on its side, never under 56 px */
  fit?: boolean;
  /**
   * writes the plate's min-width from the anchor's width, so a dropdown's list is never narrower
   * than its trigger (docs/DROPDOWNS.md 3.6); the plate's own max-width yields to it, as CSS lets
   * a min-width win over a smaller max-width
   */
  matchWidth?: boolean;
  /** the largest max-height written, in px: with `fit` the room on the plate's side is capped by it */
  maxHeight?: number;
  /** keeps the plate on its anchor while it scrolls or the window resizes; true when absent */
  follow?: boolean;
  /** called after each placement with where the plate went */
  onPlace?: (placed: Placed) => void;
};

/** A placement: the plate's fixed position, the side it took and the max-height `fit` wrote. */
export type Placed = {
  left: number;
  top: number;
  placement: Placement;
  side: PlacedSide;
  maxHeight: number | null;
};

/** The anchor of a plate: an element, or a point such as a context menu's pointer. */
export type PlaceAnchor = Element | VirtualElement;

/** A zero size anchor at a viewport point: the pointer of a right click. */
export function pointAnchor(x: number, y: number, contextElement?: Element): VirtualElement {
  return {
    getBoundingClientRect: () => ({
      x,
      y,
      left: x,
      top: y,
      right: x,
      bottom: y,
      width: 0,
      height: 0,
    }),
    ...(contextElement === undefined ? {} : { contextElement }),
  };
}

/** The floating-ui placement a side and an alignment ask for first. */
export function placementOf(side: PlaceSide, align: PlaceAlign = 'start'): Placement {
  if (side === 'right') return 'right-start';
  if (side === 'point') return 'bottom-start';
  if (align === 'center') return 'bottom';
  return align === 'end' ? 'bottom-end' : 'bottom-start';
}

/** The placements tried in order when the first one overflows the window. */
export function fallbacksOf(side: PlaceSide, align: PlaceAlign = 'start'): Placement[] {
  if (side === 'right') return ['left-start'];
  if (side === 'point') return ['bottom-end', 'top-start', 'top-end'];
  if (align === 'center') return ['top'];
  return [align === 'end' ? 'top-end' : 'top-start'];
}

type Box = { x: number; y: number; width: number; height: number };

/**
 * The phone rule of `placeMenu` (Menu.tsx 163 to 172; docs/NEXT.md 4.1.3 item 18): on a window
 * under 720 px, a submenu with no room on the right of its row and none on the left drops under
 * its row, indented by 16 px, so the row that opened it stays in view. Null when the rule does
 * not apply.
 */
export function phoneSubmenu(
  reference: Box,
  floating: { width: number },
  viewportWidth: number,
  margin = VIEWPORT_MARGIN,
): { x: number; y: number } | null {
  if (viewportWidth >= PHONE_WIDTH) return null;
  const rightFits =
    reference.x + reference.width - SUBMENU_OVERLAP + floating.width <= viewportWidth - margin;
  const leftFits = reference.x - floating.width + SUBMENU_OVERLAP >= margin;
  if (rightFits || leftFits) return null;
  return { x: reference.x + SUBMENU_INDENT, y: reference.y + reference.height };
}

function phoneSubmenuMiddleware(margin: number): Middleware {
  return {
    name: 'phoneSubmenu',
    fn(state) {
      const width = typeof window === 'undefined' ? Infinity : window.innerWidth;
      const under = phoneSubmenu(state.rects.reference, state.rects.floating, width, margin);
      if (under === null) return {};
      return { x: under.x, y: under.y, data: { under: true } };
    },
  };
}

function sideOf(placement: Placement, under: boolean): PlacedSide {
  if (under) return 'under-row';
  if (placement.startsWith('top')) return 'above';
  if (placement.startsWith('right')) return 'right';
  if (placement.startsWith('left')) return 'left';
  return 'below';
}

function middlewareOf(options: PlaceOptions): Middleware[] {
  const side = options.side ?? 'below';
  const align = options.align ?? 'start';
  const margin = options.margin ?? VIEWPORT_MARGIN;
  const gap = options.gap ?? (side === 'below' ? 2 : 0);
  const list: Middleware[] = [
    side === 'right'
      ? gap > 0
        ? offset({ mainAxis: gap })
        : offset({ mainAxis: -SUBMENU_OVERLAP, crossAxis: -SUBMENU_OVERLAP })
      : offset({ mainAxis: gap }),
    flip({ padding: margin, fallbackPlacements: fallbacksOf(side, align) }),
  ];
  if (side === 'right') list.push(phoneSubmenuMiddleware(margin));
  /* a plate at the pointer has nothing to keep in view, so it moves up until it fits and has the
     whole window's height: `size` reads that height once `shift` has run */
  if (side === 'point') list.push(shift({ padding: margin, crossAxis: true }));
  /* `size` before `shift`: floating-ui's `size` reads the whole clipping height once `shift` has
     run on that axis, so a fitted plate taller than the room on its side was moved over its anchor
     (the font picker at 884 px from top 8, over its control; build/d2.md request 1). Before
     `shift` it writes the room on the side the plate took, the plate scrolls inside it, and
     `shift` then finds nothing to move on that axis. */
  if (options.fit === true || options.matchWidth === true || options.maxHeight !== undefined)
    list.push(
      size({
        padding: margin,
        apply({ availableHeight, elements, rects }) {
          const style = elements.floating.style;
          if (options.fit === true) {
            const room = Math.max(MIN_FIT_HEIGHT, Math.floor(availableHeight));
            const cap = options.maxHeight;
            style.maxHeight = `${cap === undefined ? room : Math.min(cap, room)}px`;
          } else if (options.maxHeight !== undefined) style.maxHeight = `${options.maxHeight}px`;
          /* the trigger's width as the list's least width (a dropdown, DROPDOWNS.md 3.6) */
          if (options.matchWidth === true)
            style.minWidth = `${Math.round(rects.reference.width)}px`;
        },
      }),
    );
  if (side !== 'point') list.push(shift({ padding: margin, crossAxis: true }));
  return list;
}

/**
 * Places a plate once: computes its position and resolves with the placement; `place()` writes
 * it.
 */
export async function placeOnce(
  anchor: PlaceAnchor,
  plate: HTMLElement,
  options: PlaceOptions = {},
): Promise<Placed> {
  const side = options.side ?? 'below';
  const result = await computePosition(anchor, plate, {
    strategy: 'fixed',
    placement: placementOf(side, options.align ?? 'start'),
    middleware: middlewareOf(options),
  });
  const placed: Placed = {
    left: Math.round(result.x),
    top: Math.round(result.y),
    placement: result.placement,
    side: sideOf(result.placement, result.middlewareData.phoneSubmenu?.under === true),
    maxHeight:
      options.fit === true || options.maxHeight !== undefined
        ? parseFloat(plate.style.maxHeight) || null
        : null,
  };
  return placed;
}

/** The anchor's box in the window, for an element or a virtual anchor (a pointer). */
function anchorBox(anchor: PlaceAnchor): { x: number; y: number; w: number; h: number } {
  const r = anchor.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/**
 * Where a plate grows from (docs/REBUILD.md 2.3, "Overlay entry"): the point of its edge that faces
 * the anchor, at the anchor's centre along that edge, and the direction it starts from, toward
 * the anchor by --pt-rise. Pure, for the tests: the plate's place and size, the anchor's box and
 * the side the plate took.
 */
export function entryOf(
  placed: Pick<Placed, 'left' | 'top' | 'side'>,
  size: { w: number; h: number },
  anchor: { x: number; y: number; w: number; h: number },
): { origin: string; x: string; y: string } {
  const clamp = (n: number, max: number) => Math.round(Math.min(Math.max(n, 0), max));
  const cx = clamp(anchor.x + anchor.w / 2 - placed.left, size.w);
  const cy = clamp(anchor.y + anchor.h / 2 - placed.top, size.h);
  const toward = 'calc(var(--pt-rise) * -1)';
  const away = 'var(--pt-rise)';
  switch (placed.side) {
    case 'above':
      return { origin: `${cx}px ${size.h}px`, x: '0px', y: away };
    case 'right':
      return { origin: `0px ${cy}px`, x: toward, y: '0px' };
    case 'left':
      return { origin: `${size.w}px ${cy}px`, x: away, y: '0px' };
    default:
      return { origin: `${cx}px 0px`, x: '0px', y: toward };
  }
}

function write(plate: HTMLElement, placed: Placed, anchor: PlaceAnchor): void {
  plate.style.position = 'fixed';
  plate.style.left = `${placed.left}px`;
  plate.style.top = `${placed.top}px`;
  plate.dataset.place = placed.side;
  /* the entry reads these (tokens.css `[data-place]`): the plate grows from its anchor */
  const entry = entryOf(placed, { w: plate.offsetWidth, h: plate.offsetHeight }, anchorBox(anchor));
  plate.style.setProperty('--pt-origin', entry.origin);
  plate.style.setProperty('--pt-enter-x', entry.x);
  plate.style.setProperty('--pt-enter-y', entry.y);
}

/**
 * Places a plate on its anchor and keeps it there while it is open (`autoUpdate` on scroll,
 * resize, the anchor's and the plate's size, and layout shifts). Returns the function that stops
 * following; call it when the plate closes. A placement that resolves after the stop is dropped.
 */
export function place(
  anchor: PlaceAnchor,
  plate: HTMLElement,
  options: PlaceOptions = {},
): () => void {
  let stopped = false;
  let run = 0;
  const update = (): void => {
    run += 1;
    const mine = run;
    void placeOnce(anchor, plate, options).then((placed) => {
      if (stopped || mine !== run) return;
      write(plate, placed, anchor);
      options.onPlace?.(placed);
    });
  };
  if (options.follow === false) {
    update();
    return () => {
      stopped = true;
    };
  }
  const cleanup = autoUpdate(anchor, plate, update);
  return () => {
    stopped = true;
    cleanup();
  };
}

/** The band's Menus key (MenusKey.tsx), which gives the menus' panel its place and its focus. */
export function menusKey(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-control="toolbar.menus"]');
}
