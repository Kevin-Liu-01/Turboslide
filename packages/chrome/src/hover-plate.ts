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
// What the plate marks: the control the keyboard focused (`:focus-visible`) or the control under
// a mouse or a pen, whichever input marked one last (the other stands in when that one leaves),
// else the control whose menu is open (`aria-expanded="true"`). The keyboard's ring stays on its
// control while the pointer holds the plate.
// It slides to a neighbour, a control at most MOTION.plate.neighbourGap px away, or to any control
// while a slide still runs, over `plateSlideMs(d)` on the spring; it enters anywhere else from
// scale .94, opacity .7 and 4 px back along the pointer's path; it leaves over the out duration.
// A touch never moves it, and tokens.css hides it on a device without hover and in forced
// colours, where the controls keep their own grounds.
//
// The slide carries the pointer's momentum (Recordly's `sliding-highlight.tsx` at 670e2cd2, lines
// 41 to 118, re-typed as behaviour on this lane's timing): the mouse's velocity, read in the
// capture phase and fresh for MOTION.plate.velocityWindowMs, is projected on the plate's
// displacement so only motion toward the target counts, and a slide that starts while another is
// still running takes that spring's signed velocity along the old path instead, so a quick
// reversal goes on a moment before it turns. The launch is clamped (lower on an enter from rest),
// the spring is solved once for it and baked into the `linear()` easing, so the plate still moves
// on the compositor over `clip-path`. Reduced motion draws no slide at all.
import {
  MOTION,
  easeCss,
  plateSlideMs,
  springAt,
  springCss,
  springRate,
  springSlopeAt,
} from '@turboslide/theme/scale';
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

/** Past this distance from every control of its group, a pointer in a gap drops the plate. */
const DROP_PX = MOTION.plate.neighbourGap / 2;

/** How far a point is from a rectangle, 0 inside it. */
function distanceTo(rect: DOMRect, x: number, y: number): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);
  return Math.hypot(dx, dy);
}

/**
 * Whether a point in a group's gaps is near one of its controls: within DROP_PX of the marked one
 * or of any other. A fast pointer crossing the gap past a control it skipped (a flick lands one
 * sample there) keeps the plate sliding instead of dropping it and entering again from rest.
 */
function nearAControl(group: HTMLElement, marked: HTMLElement, x: number, y: number): boolean {
  if (distanceTo(marked.getBoundingClientRect(), x, y) <= DROP_PX) return true;
  for (const item of group.querySelectorAll<HTMLElement>(PLATE_ITEM)) {
    if (item === marked || plateItem(item)?.group !== group) continue;
    if (distanceTo(item.getBoundingClientRect(), x, y) <= DROP_PX) return true;
  }
  return false;
}

/** A control's place inside its group's scrolled content, in px, and its corner. */
export type PlateBox = { x: number; y: number; w: number; h: number; radius: string };

/** A point or a velocity in px (a velocity in px per ms). */
export type Vector = { x: number; y: number };

/** A box's centre. */
export function centreOf(box: PlateBox): Vector {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/** A running slide: its centres, its length and its launch, enough to read where it is now. */
export type Slide = { from: Vector; to: Vector; duration: number; launch: number };

/** Where a slide's centre is at `elapsed` ms. */
export function slideCentre(slide: Slide, elapsed: number): Vector {
  const p = springAt(Math.min(1, Math.max(0, elapsed / slide.duration)), slide.launch);
  return {
    x: slide.from.x + (slide.to.x - slide.from.x) * p,
    y: slide.from.y + (slide.to.y - slide.from.y) * p,
  };
}

/** A slide's velocity at `elapsed` ms, in px per ms along its own path (signed). */
export function slideVelocity(slide: Slide, elapsed: number): Vector {
  const slope = springSlopeAt(Math.min(1, Math.max(0, elapsed / slide.duration)), slide.launch);
  const perMs = slope / slide.duration;
  return { x: (slide.to.x - slide.from.x) * perMs, y: (slide.to.y - slide.from.y) * perMs };
}

/**
 * The launch of a slide over `displacement` px lasting `durationMs`, in progress per slide length
 * (springCss's argument): while another slide still runs, that slide's signed velocity carried
 * along the old path (`carried`, px per ms); else the pointer's velocity (px per ms) projected on
 * the displacement, only its part toward the target. Clamped to the spring's rate either way, to
 * MOTION.plate.enterLaunchCap of it on an enter from rest.
 */
export function plateLaunch(input: {
  displacement: Vector;
  durationMs: number;
  pointer: Vector;
  carried?: Vector | null;
  entering?: boolean;
}): number {
  const { x, y } = input.displacement;
  const squared = x * x + y * y;
  if (squared === 0 || input.durationMs <= 0) return 0;
  const along =
    input.carried === undefined || input.carried === null
      ? Math.max(0, input.pointer.x * x + input.pointer.y * y)
      : input.carried.x * x + input.carried.y * y;
  const w = springRate();
  const cap = w * (input.entering === true ? MOTION.plate.enterLaunchCap : MOTION.plate.launchCap);
  return Math.max(-w, Math.min(cap, (along / squared) * input.durationMs));
}

/** The mouse's last place and its velocity, read by the listeners below. */
let pointerAt: { x: number; y: number; time: number } | null = null;
let pointerMotion: { velocity: Vector; receivedAt: number } | null = null;

/**
 * Reads the mouse's velocity from `pointerover` and `pointermove` (a touch has none). A move after
 * a rest longer than the window counts as one frame's travel.
 */
function trackPointer(event: PointerEvent): void {
  if (event.pointerType !== 'mouse') return;
  const previous = pointerAt;
  pointerAt = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  if (previous === null) return;
  const dx = event.clientX - previous.x;
  const dy = event.clientY - previous.y;
  if (dx === 0 && dy === 0) return;
  const elapsed = event.timeStamp - previous.time;
  const ms = elapsed > 0 && elapsed < MOTION.plate.velocityWindowMs ? elapsed : 1000 / 60;
  /* the delivery time decides freshness, so a queued input still steers the plate */
  pointerMotion = { velocity: { x: dx / ms, y: dy / ms }, receivedAt: performance.now() };
}

/** The mouse's velocity in px per ms, or none once its last move is older than the window. */
export function pointerVelocity(now = performance.now()): Vector {
  if (pointerMotion === null || now - pointerMotion.receivedAt > MOTION.plate.velocityWindowMs)
    return { x: 0, y: 0 };
  return pointerMotion.velocity;
}

/** The gap between two boxes along the axis that separates them; 0 when they touch or overlap. */
export function gapBetween(a: PlateBox, b: PlateBox): number {
  const across = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const down = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.max(across, down);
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
  /* the input that marked a control last: a pointer that moves after the keyboard took the
     plate takes it back, and the keyboard's next focus takes it again */
  private lead: Reason = 'hover';
  private target: HTMLElement | null = null;
  private box: PlateBox | null = null;
  private shape: Animation | null = null;
  private slide: Slide | null = null;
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
    if (item !== null) this.lead = reason;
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
    const focused = live(this.focused);
    const hovered = live(this.hovered);
    const next =
      (this.lead === 'hover' ? (hovered ?? focused) : (focused ?? hovered)) ?? this.openItem();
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
    /* the slide still running, if any, and where along it the plate is now */
    const elapsed = this.shape?.currentTime;
    const running =
      this.slide !== null && typeof elapsed === 'number' && elapsed < this.slide.duration
        ? { slide: this.slide, elapsed }
        : null;
    this.shape?.cancel();
    this.shape = null;
    this.slide = null;
    this.fade?.cancel();
    this.fade = null;
    this.element.style.clipPath = to;
    this.element.style.opacity = '1';
    if (still) return;
    /* a neighbour, or any control while a slide still runs: a moving plate goes on, carrying its
       momentum, where a flick skipped the control between (never a fresh enter mid-motion) */
    const neighbour =
      previous !== null &&
      from !== 'none' &&
      (running !== null || gapBetween(previous, box) <= MOTION.plate.neighbourGap);
    if (neighbour) {
      const here =
        running === null ? centreOf(previous) : slideCentre(running.slide, running.elapsed);
      const there = centreOf(box);
      const displacement = { x: there.x - here.x, y: there.y - here.y };
      const duration = plateSlideMs(Math.hypot(displacement.x, displacement.y));
      const launch = plateLaunch({
        displacement,
        durationMs: duration,
        pointer: pointerVelocity(),
        carried: running === null ? null : slideVelocity(running.slide, running.elapsed),
      });
      this.shape = this.element.animate([{ clipPath: from }, { clipPath: to }], {
        duration,
        easing: springCss(launch),
      });
      this.slide = { from: here, to: there, duration, launch };
      return;
    }
    const startBox = enterBox(box, direction);
    const start = insetOf(startBox, width, height);
    const here = centreOf(startBox);
    const there = centreOf(box);
    const launch = plateLaunch({
      displacement: { x: there.x - here.x, y: there.y - here.y },
      durationMs: MOTION.inMs,
      pointer: pointerVelocity(),
      entering: true,
    });
    this.shape = this.element.animate([{ clipPath: start }, { clipPath: to }], {
      duration: MOTION.inMs,
      easing: springCss(launch),
    });
    this.slide = { from: here, to: there, duration: MOTION.inMs, launch };
    this.fade = this.element.animate([{ opacity: MOTION.plate.enterOpacity }, { opacity: 1 }], {
      duration: MOTION.inMs,
      easing: easeCss(),
    });
  }

  private leave(): void {
    if (this.target === null) return;
    this.target = null;
    this.box = null;
    this.slide = null;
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
  trackPointer(event);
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
  trackPointer(event);
  last = { x: event.clientX, y: event.clientY };
  const plate = hoverPlate;
  if (plate === null || plate.hoverTarget === null) return;
  if (plateItem(event.target)?.group === plate.group) return;
  if (
    !plate.group.contains(event.target as Node) ||
    !nearAControl(plate.group, plate.hoverTarget, event.clientX, event.clientY)
  )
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
    pointerAt = null;
    pointerMotion = null;
    document.removeEventListener('pointerover', onPointerOver, true);
    document.removeEventListener('pointermove', onPointerMove, { capture: true });
    document.removeEventListener('pointerout', onPointerOut, true);
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
  };
}
