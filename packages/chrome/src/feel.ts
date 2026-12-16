// The document-wide part of the kit (docs/REBUILD.md 2.2, 2.3 and R4), plain DOM so a page that
// runs no React installs it too: three capture-phase listeners that every surface shares.
//
// - The press. A `pointerdown` on a control marks it `data-press` in the input's own task, and
//   tokens.css scales it to --pt-press (--pt-press-small for a menu row, an option or a tall
//   control) with no transition, so the press is on screen in the next frame. The release, on
//   `pointerup`, `pointercancel` or the window's blur, returns the scale over the out duration on
//   the house curve (MOTION of the theme's scale). A disabled control, a draggable card, anything
//   on a slide and a surface wider or taller than PRESS_MAX_PX take no press.
// - No click on a moving target. The same `pointerdown` finishes every running animation of the
//   element under the pointer and of its ancestors (a menu growing from its trigger, a toast
//   arriving), so the press lands on the frame the person aimed at. Loops and the slide's own
//   animations are left alone.
// - Focus rings for keyboard users only. A control focused by a pointer is marked
//   `data-pointer-focus` while it keeps the focus, and tokens.css hides its ring: a key pressed
//   after a click (an editor shortcut) never draws a ring on the control last clicked. Tab clears
//   the mark before the focus moves, and a text field keeps its own focus look whatever the input.
//   Recordly's pointer focus guard, re-typed as behaviour (`src/lib/pointerFocus.ts`, REBUILD.md
//   2.5 R4).
// - The hover plates (hover-plate.ts), whose focus listener runs after the one above, so a control
//   a pointer focused never takes the keyboard's plate.
import { MOTION, easeCss } from '@turboslide/theme/scale';
import { motionReduced } from '@turboslide/viewer/reduce-motion';

import { installHoverPlates } from './hover-plate';

/** The attribute a pressed control carries: '' for the press scale, 'small' for the small one. */
export const PRESS_ATTRIBUTE = 'data-press';

/** The attribute a control focused by a pointer carries while it holds the focus. */
export const POINTER_FOCUS_ATTRIBUTE = 'data-pointer-focus';

/** What takes a press: the controls of the chrome, by element and by role. */
export const PRESSABLE =
  'button, a[href], summary, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]';

/** The controls that take the small press: rows and options, which sit edge to edge in a list. */
const SMALL_PRESS =
  '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"]';

/** What never takes a press: a disabled control, a card that drags, anything on a slide. */
const NO_PRESS =
  ':disabled, [aria-disabled="true"], [draggable="true"], [data-no-press], [data-no-press] *, .ts-sheet *, .ts-stage *';

/** A control this wide or tall is a surface (a card, a panel row), not a key; it takes no press. */
export const PRESS_MAX_PX = 480;

/** A control taller than this takes the small press: a big key moves its edges less. */
const SMALL_PRESS_MIN_PX = 48;

/** Text entry keeps its own focus look whatever the input. */
const TEXT_ENTRY = 'input, textarea, select, [role="textbox"], [role="combobox"][contenteditable]';

/** The control a pointerdown on `target` presses, or null. */
export function pressTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const control = target.closest<HTMLElement>(PRESSABLE);
  if (control === null || control.matches(NO_PRESS)) return null;
  const box = control.getBoundingClientRect();
  if (box.width > PRESS_MAX_PX || box.height > PRESS_MAX_PX) return null;
  return control;
}

/** The press a control takes: 'small' for a row, an option or a tall key, '' otherwise. */
export function pressKind(control: HTMLElement): '' | 'small' {
  if (control.matches(SMALL_PRESS)) return 'small';
  return control.getBoundingClientRect().height > SMALL_PRESS_MIN_PX ? 'small' : '';
}

/**
 * Finishes every running animation of `target` and its ancestors that ends on its own, so a press
 * lands on the frame the person aimed at (docs/REBUILD.md 2.2). An infinite animation and the
 * slide's own motion (anything inside `.ts-sheet` or `.ts-stage`) run on.
 */
export function finishUnder(target: EventTarget | null): void {
  if (!(target instanceof Element) || target.closest('.ts-sheet, .ts-stage') !== null) return;
  for (let node: Element | null = target; node !== null; node = node.parentElement) {
    if (typeof node.getAnimations !== 'function') return;
    for (const animation of node.getAnimations()) {
      if (animation.playState !== 'running') continue;
      const timing = animation.effect?.getComputedTiming();
      if (timing === undefined || timing.iterations === Infinity) continue;
      try {
        animation.finish();
      } catch {
        /* an animation the engine cannot finish keeps running */
      }
    }
  }
}

let pressed: HTMLElement | null = null;
let pointerFocused: HTMLElement | null = null;
let pointerInput = false;

function release(): void {
  const control = pressed;
  pressed = null;
  if (control === null) return;
  const kind = control.getAttribute(PRESS_ATTRIBUTE);
  control.removeAttribute(PRESS_ATTRIBUTE);
  if (!control.isConnected || motionReduced() || typeof control.animate !== 'function') return;
  const from = kind === 'small' ? MOTION.pressSmall : MOTION.press;
  control.animate([{ scale: String(from) }, { scale: '1' }], {
    duration: MOTION.outMs,
    easing: easeCss(),
  });
}

function clearPointerFocus(): void {
  pointerFocused?.removeAttribute(POINTER_FOCUS_ATTRIBUTE);
  pointerFocused = null;
}

function markPointerFocus(element: HTMLElement): void {
  if (element.matches(TEXT_ENTRY) || element.isContentEditable) return;
  pointerFocused = element;
  element.setAttribute(POINTER_FOCUS_ATTRIBUTE, '');
}

function onPointerDown(event: PointerEvent): void {
  finishUnder(event.target);
  release();
  if (event.button === 0) {
    const control = pressTarget(event.target);
    if (control !== null) {
      pressed = control;
      control.setAttribute(PRESS_ATTRIBUTE, pressKind(control));
    }
  }
  pointerInput = true;
  clearPointerFocus();
  /* a press on the control that already holds the focus sends no focusin */
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    event.target instanceof Node &&
    active.contains(event.target)
  )
    markPointerFocus(active);
}

function onFocusIn(event: FocusEvent): void {
  clearPointerFocus();
  if (pointerInput && event.target instanceof HTMLElement) markPointerFocus(event.target);
}

function onFocusOut(event: FocusEvent): void {
  if (event.target === pointerFocused) clearPointerFocus();
}

function onKeyDown(event: KeyboardEvent): void {
  pointerInput = false;
  /* Tab moves the focus by hand: the ring comes back on the control it lands on */
  if (event.key === 'Tab') clearPointerFocus();
}

function onBlur(): void {
  release();
  pointerInput = false;
  clearPointerFocus();
}

let installed = 0;

/**
 * Installs the press, the finish under the pointer, the pointer focus mark and the hover plates on
 * the document.
 * Counted, so every shell and page may call it: the listeners go when the last caller's cleanup
 * runs.
 */
export function installFeel(): () => void {
  if (typeof document === 'undefined') return () => undefined;
  installed += 1;
  if (installed === 1) {
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    document.addEventListener('dragstart', release, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
  }
  const plates = installHoverPlates();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    plates();
    installed -= 1;
    if (installed > 0) return;
    release();
    clearPointerFocus();
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('pointerup', release, true);
    document.removeEventListener('pointercancel', release, true);
    document.removeEventListener('dragstart', release, true);
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur);
  };
}
