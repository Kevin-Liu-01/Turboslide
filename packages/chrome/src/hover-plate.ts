// The hover plate (docs/REBUILD.md 2.4 G6): one ground per control group that slides to the
// control under the pointer, so a row of keys reads as one instrument and the eye follows one
// shape instead of a ground that blinks off on one key and on at the next. Re-typed as behaviour
// from Recordly's sliding highlight (`sliding-highlight.tsx`) and the portfolio brief (section 4,
// "Shared plate"); no code is copied.
//
// A group is a toolbar, a menu bar, a menu, or any element marked `data-plate-group` (the /decks
// view and sort keys). Nothing is mounted per component: `installHoverPlates` listens on the
// document in the capture phase and gives a group its plate the first time a pointer or the
// keyboard reaches one of its controls. The plate is an empty span appended to the group, drawn
// under the controls (`z-index: -1` inside the group's own stacking context) and shaped with
// `clip-path: inset(... round r)`, so it copies each control's corner at any size and moves on the
// compositor (docs/REBUILD.md 2.2: a settle runs on transform, opacity or clip-path only).
//
// What the plate marks, first that applies: the control the keyboard focused (`:focus-visible`),
// the control under a mouse or a pen, and
// the control whose menu is open (`aria-expanded="true"`). It slides to a neighbour, a control at
// most MOTION.plate.neighbourGap px away, over `plateSlideMs(d)` on the spring; it enters anywhere
// else from scale .94, opacity .7 and 4 px back along the pointer's path; it leaves over the out
// duration. A touch never moves it, and tokens.css hides it on a device without hover and in
// forced colours, where the controls keep their own grounds.
import { MOTION, easeCss, plateSlideMs, springCss } from '@turboslide/theme/scale';
import { motionReduced } from '@turboslide/viewer/reduce-motion';

/** The elements that hold one plate. */
export const PLATE_GROUP = '[data-plate-group], [role="toolbar"], [role="menubar"], [role="menu"]';

/** The controls a plate marks. */
export const PLATE_ITEM =
  'button, a[href], [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]';

/** A control the plate skips: disabled, opted out, or a separator drawn as a button. */
const NOT_ITEM = ':disabled, [aria-disabled="true"], [data-no-plate]';

/** The plate element's class (tokens.css). */
export const PLATE_CLASS = 'pt-hover-plate';

/** Present on a group once its plate exists; the controls' own hover grounds turn off under it. */
export const PLATED_ATTRIBUTE = 'data-plated';

/** Past this distance from the marked control, a pointer resting between controls drops it. */
const DROP_PX = MOTION.plate.neighbourGap / 2;

/** A control's place inside its group's scrolled content, in px, and its corner. */
export type PlateBox = { x: number; y: number; w: number; h: number; radius: string };

/** The gap between two boxes along the axis that separates them; 0 when they touch or overlap. */
export function gapBetween(a: PlateBox, b: PlateBox): number {
  const across = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const down = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.max(across, down);
}

/** The distance between two boxes' centres. */
export function centreDistance(a: PlateBox, b: PlateBox): number {
  return Math.hypot(a.x + a.w / 2 - (b.x + b.w / 2), a.y + a.h / 2 - (b.y + b.h / 2));
}

/** The clip-path that shows `box` on a plate of `width` by `height`. */
export function insetOf(box: PlateBox, width: number, height: number): string {
  const r = (n: number) => `${Math.round(n * 100) / 100}px`;
  const top = box.y;
  const left = box.x;
  const right = width - box.x - box.w;
  const bottom = height - box.y - box.h;
  return `inset(${r(top)} ${r(right)} ${r(bottom)} ${r(left)} round ${box.radius})`;
}

/**
 * Where an entering plate starts: the box at MOTION.plate.enterScale about its centre, moved
 * MOTION.plate.enterBack px against `direction` (the pointer's last step; none for the keyboard).
 */
export function enterBox(box: PlateBox, direction: { dx: number; dy: number } | null): PlateBox {
  const { enterScale, enterBack } = MOTION.plate;
  const w = box.w * enterScale;
  const h = box.h * enterScale;
  const dx = direction?.dx ?? 0;
  const dy = direction?.dy ?? 0;
  const length = Math.hypot(dx, dy);
  const ox = length === 0 ? 0 : (-dx / length) * enterBack;
  const oy = length === 0 ? 0 : (-dy / length) * enterBack;
  return {
    x: box.x + (box.w - w) / 2 + ox,
    y: box.y + (box.h - h) / 2 + oy,
    w,
    h,
    radius: box.radius,
  };
}

/** The group a control's plate belongs to, or null when it has none or is not a control. */
export function plateItem(
  target: EventTarget | null,
): { group: HTMLElement; item: HTMLElement } | null {
  if (!(target instanceof Element)) return null;
  const item = target.closest<HTMLElement>(PLATE_ITEM);
  if (item === null || item.matches(NOT_ITEM)) return null;
  const group = item.closest<HTMLElement>(PLATE_GROUP);
  if (group === null || group === item) return null;
  /* a picker or a list floating out of the group's subtree in the top layer is its own surface */
  const surface = item.closest('[popover], dialog');
  if (surface !== null && surface !== group && group.contains(surface)) return null;
  return { group, item };
}

type Reason = 'focus' | 'hover';

class Plate {
  readonly group: HTMLElement;
  readonly element: HTMLSpanElement;
  private readonly observer: MutationObserver | null;
  private hovered: HTMLElement | null = null;
  private focused: HTMLElement | null = null;
  private target: HTMLElement | null = null;
  private box: PlateBox | null = null;
  private shape: Animation | null = null;
  private fade: Animation | null = null;

  constructor(group: HTMLElement) {
    this.group = group;
    this.element = document.createElement('span');
    this.element.className = PLATE_CLASS;
    this.element.setAttribute('aria-hidden', 'true');
    if (getComputedStyle(group).position === 'static') group.style.position = 'relative';
    group.setAttribute(PLATED_ATTRIBUTE, '');
    group.append(this.element);
    this.observer =
      typeof MutationObserver === 'function'
        ? new MutationObserver(() => this.refresh(null))
        : null;
    this.observer?.observe(group, {
      attributes: true,
      attributeFilter: ['aria-expanded'],
      subtree: true,
    });
  }

  set(reason: Reason, item: HTMLElement | null, direction: { dx: number; dy: number } | null) {
    if (reason === 'focus') this.focused = item;
    else this.hovered = item;
    this.refresh(direction);
  }

  /** The control the pointer last marked, for the drop distance. */
  get hoverTarget(): HTMLElement | null {
    return this.hovered;
  }

  get shownBox(): PlateBox | null {
    return this.box;
  }

  private openItem(): HTMLElement | null {
    for (const item of this.group.querySelectorAll<HTMLElement>('[aria-expanded="true"]'))
      if (plateItem(item)?.group === this.group) return item;
    return null;
  }

  refresh(direction: { dx: number; dy: number } | null): void {
    const live = (el: HTMLElement | null) => (el !== null && el.isConnected ? el : null);
    const next = live(this.focused) ?? live(this.hovered) ?? this.openItem();
    this.moveTo(next, direction);
  }

  private measure(item: HTMLElement): PlateBox {
    const group = this.group.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    /* the box without the press: the layout size about the drawn centre */
    const w = item.offsetWidth || rect.width;
    const h = item.offsetHeight || rect.height;
    const cx = rect.left + rect.width / 2 - group.left - this.group.clientLeft;
    const cy = rect.top + rect.height / 2 - group.top - this.group.clientTop;
    return {
      x: cx - w / 2 + this.group.scrollLeft,
      y: cy - h / 2 + this.group.scrollTop,
      w,
      h,
      radius: getComputedStyle(item).borderRadius || '0px',
    };
  }

  private moveTo(item: HTMLElement | null, direction: { dx: number; dy: number } | null): void {
    if (item === null) {
      this.leave();
      return;
    }
    const box = this.measure(item);
    const same =
      item === this.target &&
      this.box !== null &&
      this.box.x === box.x &&
      this.box.y === box.y &&
      this.box.w === box.w &&
      this.box.h === box.h;
    if (same) return;
    const width = this.group.scrollWidth;
    const height = this.group.scrollHeight;
    this.element.style.width = `${width}px`;
    this.element.style.height = `${height}px`;
    const to = insetOf(box, width, height);
    const previous = this.box;
    this.target = item;
    this.box = box;
    const still = motionReduced() || typeof this.element.animate !== 'function';
    const from = getComputedStyle(this.element).clipPath;
    this.shape?.cancel();
    this.shape = null;
    this.fade?.cancel();
    this.fade = null;
    this.element.style.clipPath = to;
    this.element.style.opacity = '1';
    if (still) return;
    const neighbour =
      previous !== null &&
      from !== 'none' &&
      gapBetween(previous, box) <= MOTION.plate.neighbourGap;
    if (neighbour) {
      this.shape = this.element.animate([{ clipPath: from }, { clipPath: to }], {
        duration: plateSlideMs(centreDistance(previous, box)),
        easing: springCss(),
      });
      return;
    }
    const start = insetOf(enterBox(box, direction), width, height);
    this.shape = this.element.animate([{ clipPath: start }, { clipPath: to }], {
      duration: MOTION.inMs,
      easing: springCss(),
    });
    this.fade = this.element.animate([{ opacity: MOTION.plate.enterOpacity }, { opacity: 1 }], {
      duration: MOTION.inMs,
      easing: easeCss(),
    });
  }

  private leave(): void {
    if (this.target === null) return;
    this.target = null;
    this.box = null;
    this.fade?.cancel();
    this.fade = null;
    const from = getComputedStyle(this.element).opacity;
    this.element.style.opacity = '0';
    if (motionReduced() || typeof this.element.animate !== 'function') return;
    this.fade = this.element.animate([{ opacity: from }, { opacity: 0 }], {
      duration: MOTION.outMs,
      easing: easeCss(),
    });
  }
}

const plates = new WeakMap<HTMLElement, Plate>();
let hoverPlate: Plate | null = null;
let last: { x: number; y: number } | null = null;

function plateOf(group: HTMLElement): Plate {
  let plate = plates.get(group);
  if (plate === undefined || !plate.element.isConnected) {
    plate = new Plate(group);
    plates.set(group, plate);
  }
  return plate;
}

/** The plate a group already has, for tests and the probe. */
export function plateElement(group: HTMLElement): HTMLSpanElement | null {
  return plates.get(group)?.element ?? null;
}

function step(event: PointerEvent): { dx: number; dy: number } | null {
  const previous = last;
  last = { x: event.clientX, y: event.clientY };
  if (previous === null) return null;
  return { dx: event.clientX - previous.x, dy: event.clientY - previous.y };
}

function onPointerOver(event: PointerEvent): void {
  if (event.pointerType === 'touch') return;
  const found = plateItem(event.target);
  const direction = step(event);
  if (found === null) return;
  const plate = plateOf(found.group);
  if (hoverPlate !== null && hoverPlate !== plate) hoverPlate.set('hover', null, null);
  hoverPlate = plate;
  plate.set('hover', found.item, direction);
}

function onPointerMove(event: PointerEvent): void {
  if (event.pointerType === 'touch') return;
  last = { x: event.clientX, y: event.clientY };
  const plate = hoverPlate;
  if (plate === null || plate.hoverTarget === null) return;
  if (plateItem(event.target)?.group === plate.group) return;
  const target = plate.hoverTarget;
  const rect = target.getBoundingClientRect();
  const dx = Math.max(rect.left - event.clientX, 0, event.clientX - rect.right);
  const dy = Math.max(rect.top - event.clientY, 0, event.clientY - rect.bottom);
  if (Math.hypot(dx, dy) > DROP_PX || !plate.group.contains(event.target as Node))
    plate.set('hover', null, null);
}

function onPointerOut(event: PointerEvent): void {
  const plate = hoverPlate;
  if (plate === null) return;
  const into = event.relatedTarget;
  if (into instanceof Node && plate.group.contains(into)) return;
  if (!(event.target instanceof Node) || !plate.group.contains(event.target)) return;
  plate.set('hover', null, null);
  hoverPlate = null;
}

function onFocusIn(event: FocusEvent): void {
  const found = plateItem(event.target);
  if (found === null) return;
  /* only the keyboard's focus: a menu opened by the pointer focuses its first row for the keys
     without lighting it (Menu.css, docs/archive/rounds/POLISH.md 2.6 item 74) */
  const keyboard =
    found.item.matches(':focus-visible') && !found.item.hasAttribute('data-pointer-focus');
  if (!keyboard) {
    plates.get(found.group)?.set('focus', null, null);
    return;
  }
  plateOf(found.group).set('focus', found.item, null);
}

function onFocusOut(event: FocusEvent): void {
  const found = plateItem(event.target);
  if (found === null) return;
  const into = plateItem(event.relatedTarget);
  if (into !== null && into.group === found.group) return;
  plates.get(found.group)?.set('focus', null, null);
}

let installed = 0;

/** Installs the hover plates' listeners on the document; counted like `installFeel`. */
export function installHoverPlates(): () => void {
  if (typeof document === 'undefined') return () => undefined;
  installed += 1;
  if (installed === 1) {
    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    installed -= 1;
    if (installed > 0) return;
    hoverPlate = null;
    last = null;
    document.removeEventListener('pointerover', onPointerOver, true);
    document.removeEventListener('pointermove', onPointerMove, { capture: true });
    document.removeEventListener('pointerout', onPointerOut, true);
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
  };
}
