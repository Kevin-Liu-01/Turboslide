import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type {
  ComponentType,
  JSX,
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from 'react';
import { flushSync } from 'react-dom';

import type { SelectSlotProps } from '@turboslide/viewer/select-slot';

import { useFocusHold } from './FocusHold';
/* the base glyphs alone (hardening HR-PC#2): the editor registers the whole set as it loads */
import { Icon } from './icons-base';
import type { IconName } from './icons';
import { cn } from './lib/cn';
import { hideTooltip, hideTooltipUntilInput, tipProps } from './Tooltip';
import type { TipInput } from './Tooltip';
import { usePlate } from './usePlate';

import './Menu.css';
import './Select.css';

/**
 * The one dropdown of Turboslide (docs/DROPDOWNS.md 3; Kevin, 2026-10-08: "use custom
 * dropdowns!!!"). It replaces every native select, whose system popup takes none of the product's
 * corners, font, colours or layer. The behaviour is the WAI-ARIA Authoring Practices select-only
 * combobox: a `button` with `role="combobox"` keeps the focus at every step, and the active row of
 * a `role="listbox"` is named through `aria-activedescendant` (3.3). The list is always mounted,
 * hidden while closed, right after its trigger, so the window API clicks an option that exists, a
 * dialog's outside press and Tab trap read it as inside the dialog, and inherited tokens apply
 * (3.2, C4). While open it is a plate of the popover layer through `usePlate` (Layer.ts and
 * place.ts), so it draws over every dialog and stays inside the window; its rows are the menu's
 * rows (Menu.css). There is no second popover system (C3).
 *
 * `onChange` keeps the native change semantics (3.5): once per choice, only for a value other
 * than the current one, after the list closed, inside the click or keydown that chose, so a site
 * that opens a file chooser or a confirmation from the change keeps the person's activation.
 */

/** One row of the list. */
export type SelectOption<T extends string = string> = {
  /** the value onChange reports and the row's `data-value` */
  value: T;
  /** the words of the row and of the closed trigger */
  label: string;
  /** a second line under the label, in 12 px titanium */
  description?: string;
  /** a glyph of the sprite in the row's 16 px slot, and before the label in the trigger */
  icon?: IconName;
  /** drawn in --pt-disabled, skipped by the keys and the pointer */
  disabled?: boolean;
};

/** Rows that belong together: a divider before every group but the first, and a heading when named. */
export type SelectGroup<T extends string = string> = {
  heading?: string;
  options: readonly SelectOption<T>[];
  /**
   * Rows that act and are never the field's value (Share's Transfer ownership, Add expiration and
   * Remove access beside a person's role): the trigger's width is not sized over their words, so
   * the field is as wide as the values it shows (the wave 3b verify's finding 7: the role field
   * took 136 px for "Viewer" and left the person's name 40 px at 390)
   */
  actions?: boolean;
};

export type SelectProps<T extends string = string> = {
  /** the chosen value; a value no option carries shows the placeholder */
  value: string;
  options: readonly (SelectOption<T> | SelectGroup<T>)[];
  /** a different option was chosen (3.5) */
  onChange: (value: T) => void;
  /** the accessible name, as the site's aria-label is today */
  label: string;
  /**
   * the id of the visible words that name the field to a person, where `label` carries more for
   * the window API (the inspector's generated fields: `t: Align` for `set()`, read as "Align"):
   * the trigger and its list are named by them through aria-labelledby, which wins over aria-label
   * in the accessible name, and the window API keeps reading aria-label
   */
  labelledBy?: string;
  /** the trigger's data-control; each option takes `<control>.<value>` */
  control?: string;
  /** 32 px for dialogs, panels and pages; 22 px for the inspector's rows */
  size?: 'field' | 'compact';
  /** the trigger's tooltip, as the site passes to tipProps today */
  tip?: TipInput;
  disabled?: boolean;
  /** the trigger's words while no option carries the value */
  placeholder?: string;
  /** a form field: a hidden input of this name carries the value */
  name?: string;
  autoFocus?: boolean;
  onBlur?: () => void;
  /** classes on the trigger, for the site's layout (width, height, margin) */
  className?: string;
  id?: string;
};

/** The rows a list shows before it scrolls. */
export const SELECT_MAX_ROWS = 10;
/** A row's height (Menu.css `.ts-menu-item`). */
export const SELECT_ROW_HEIGHT = 28;
/**
 * The list's height cap: ten rows, the plate's 4 px of padding above and below, and its 1 px
 * border above and below. The list is `border-box` (Menu.css) with the `.pt-float` border, so a cap
 * of the rows and the padding alone left 286 px for 288 px of them, and a list of exactly ten rows
 * scrolled by 2 px and drew the scrollbar (the dropdown round's last visual pass, F8).
 */
export const SELECT_MAX_HEIGHT = SELECT_MAX_ROWS * SELECT_ROW_HEIGHT + 8 + 2;
/** PageUp and PageDown move this many enabled options. */
export const SELECT_PAGE = 10;
/** Letters typed within this many ms join the type ahead buffer (the menus', Menu.tsx). */
export const TYPE_AHEAD_MS = 1000;
/** The gap between the trigger and the list (the menus' gap under a bar title). */
const LIST_GAP = 2;
/** A label press closes an open list; the click the label then sends its control within this window is not an open. */
const LABEL_CLICK_MS = 1000;

type Row<T extends string> = { option: SelectOption<T>; index: number; action?: true };
type Section<T extends string> = { heading?: string; rows: Row<T>[] };

function isGroup<T extends string>(
  entry: SelectOption<T> | SelectGroup<T>,
): entry is SelectGroup<T> {
  return 'options' in entry;
}

/**
 * The sections of a list in order: each group is one, and the loose options between groups are
 * one each, so a divider stands before every section but the first.
 */
function sectionsOf<T extends string>(
  options: readonly (SelectOption<T> | SelectGroup<T>)[],
): { sections: Section<T>[]; rows: Row<T>[] } {
  const sections: Section<T>[] = [];
  const rows: Row<T>[] = [];
  let loose: Section<T> | null = null;
  const add = (section: Section<T>, option: SelectOption<T>, action = false) => {
    const row: Row<T> = action
      ? { option, index: rows.length, action: true }
      : { option, index: rows.length };
    rows.push(row);
    section.rows.push(row);
  };
  for (const entry of options) {
    if (isGroup(entry)) {
      loose = null;
      const section: Section<T> =
        entry.heading === undefined ? { rows: [] } : { heading: entry.heading, rows: [] };
      for (const option of entry.options) add(section, option, entry.actions === true);
      if (section.rows.length > 0) sections.push(section);
      continue;
    }
    if (loose === null) {
      loose = { rows: [] };
      sections.push(loose);
    }
    add(loose, entry);
  }
  return { sections, rows };
}

/** Lower case, whitespace collapsed: how type ahead compares labels. */
function folded(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLocaleLowerCase();
}

/**
 * True when nothing of the trigger shows: its box stands wholly outside the window, or outside the
 * box of an element that holds it and clips its overflow (a panel, a dialog's card). An element
 * with no box clips nothing (`display: contents`, a document that lays nothing out), and a trigger
 * with no box is never clipped. The body and the root are not read: their overflow is the
 * window's, which the first check reads (the editor's body is `overflow: hidden` with a box 0 px
 * tall, and read as a clip it closed the list on every scroll).
 */
function clippedWhole(element: Element, box: DOMRect): boolean {
  if (box.width === 0 && box.height === 0) return false;
  const outside = (clip: { top: number; left: number; bottom: number; right: number }) =>
    box.bottom <= clip.top ||
    box.top >= clip.bottom ||
    box.right <= clip.left ||
    box.left >= clip.right;
  if (outside({ top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth }))
    return true;
  for (
    let node = element.parentElement;
    node !== null && node !== document.body && node !== document.documentElement;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    if (!/auto|scroll|hidden|clip/.test(`${style.overflowX} ${style.overflowY} ${style.overflow}`))
      continue;
    const clip = node.getBoundingClientRect();
    if (clip.width === 0 && clip.height === 0) continue;
    if (outside(clip)) return true;
  }
  return false;
}

/** A key that types a character: one character and no modifier but Shift. */
function isPrintable(event: ReactKeyboardEvent): boolean {
  return event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  labelledBy,
  control,
  size = 'field',
  tip,
  disabled = false,
  placeholder,
  name,
  autoFocus,
  onBlur,
  className,
  id,
}: SelectProps<T>): JSX.Element {
  const base = useId();
  const triggerId = id ?? `${base}trigger`;
  const listId = `${base}list`;
  const optionId = (index: number) => `${base}option-${index}`;

  const { sections, rows } = useMemo(() => sectionsOf(options), [options]);
  const enabled = useMemo(
    () => rows.filter((row) => row.option.disabled !== true).map((row) => row.index),
    [rows],
  );
  const chosen = rows.find((row) => row.option.value === value);
  /* every set of words the trigger may show, once each: the placeholder and each option's label,
     with the icon's slot where the option draws one; a group of actions is never shown */
  const sizes = useMemo(() => {
    const seen = new Set<string>();
    const out: { label: string; icon: boolean }[] = [];
    const add = (words: string, icon: boolean) => {
      const key = `${icon ? 'i' : 't'}:${words}`;
      if (words === '' || seen.has(key)) return;
      seen.add(key);
      out.push({ label: words, icon });
    };
    if (placeholder !== undefined) add(placeholder, false);
    for (const row of rows)
      if (row.action !== true) add(row.option.label, row.option.icon !== undefined);
    return out;
  }, [rows, placeholder]);

  const [open, setOpen] = useState(false);
  const [activeRaw, setActive] = useState(-1);
  /* a list whose options shrank while open has no active row past its end */
  const active = activeRaw < rows.length ? activeRaw : -1;
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  /* the trigger holds the DOM focus. A trigger that becomes disabled while it holds the focus (the
     write its own choice started: Share's fields and the inspector's fields take `disabled` while
     the write runs) keeps the focus: the HTML attribute would drop it to the page body, where the
     editor's keys act on the slide behind the field (the keyboard verifier's pass 1 on the round,
     finding 1: Tab selected objects, Delete removed a table). It stays focusable with
     `aria-disabled`, takes no key and no click, and takes the attribute once the focus leaves: the
     focus hold every dialog control shares (FocusHold.tsx). */
  const hold = useFocusHold(disabled);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ buffer: '', at: 0 });
  /* a press on the label around the trigger closed the list; the label's click on its control
     that follows must not open it again */
  const labelPressAt = useRef(0);

  const placed = usePlate(list, {
    layer: 'popover',
    anchor: open ? trigger : null,
    open,
    side: 'below',
    align: 'start',
    gap: LIST_GAP,
    fit: true,
    matchWidth: true,
    maxHeight: SELECT_MAX_HEIGHT,
  });

  /** The option a list opens on: the chosen one when it is enabled, else the first enabled. */
  const startIndex = (): number =>
    chosen !== undefined && chosen.option.disabled !== true ? chosen.index : (enabled[0] ?? -1);

  const openAt = (index: number) => {
    /* the trigger's plate leaves, and the row that lands under a resting pointer draws none */
    hideTooltipUntilInput();
    setActive(index);
    setOpen(true);
  };

  /**
   * Chooses a row: the list closes first and the trigger keeps the focus, then onChange runs in
   * the same event when the value is new (3.5). A disabled or absent row chooses nothing. With
   * `settle`, the change's render is committed before choose returns, so the caller reads where
   * the focus went (the Tab rule of 3.3). Returns true when onChange ran.
   */
  const choose = (index: number, settle = false): boolean => {
    const row = rows[index];
    const wasOpen = open;
    if (wasOpen) {
      flushSync(() => setOpen(false));
      if (trigger !== null && document.activeElement !== trigger)
        trigger.focus({ preventScroll: true });
    }
    if (row === undefined || row.option.disabled === true) return false;
    if (row.option.value === value) return false;
    const next = row.option.value;
    if (settle) flushSync(() => onChange(next));
    else onChange(next);
    return true;
  };

  /** The latest render's choose and setActive, for the list's own listeners bound once. */
  const latest = useRef({ choose, setActive, rows });
  latest.current = { choose, setActive, rows };

  /**
   * Type ahead (3.3): letters within a second join; one letter, or the same letter again, moves to
   * the next enabled option after `from` that starts with it; more letters search from `from`.
   */
  const typeAhead = (char: string, from: number): number | undefined => {
    const now = Date.now();
    const live = now - typed.current.at < TYPE_AHEAD_MS;
    const buffer = (live ? typed.current.buffer : '') + char.toLocaleLowerCase();
    typed.current = { buffer, at: now };
    const repeated = buffer.length > 1 && [...buffer].every((each) => each === buffer[0]);
    const search = repeated ? buffer.charAt(0) : buffer;
    const at = enabled.indexOf(from);
    const startAt = search.length === 1 ? at + 1 : Math.max(at, 0);
    const order = [...enabled.slice(startAt), ...enabled.slice(0, startAt)];
    return order.find((index) => folded(rows[index]?.option.label ?? '').startsWith(search));
  };

  const typing = (): boolean =>
    typed.current.buffer !== '' && Date.now() - typed.current.at < TYPE_AHEAD_MS;

  /** The enabled option `step` places after the active one, held at the first and the last. */
  const moved = (step: number): number => {
    if (enabled.length === 0) return -1;
    const at = enabled.indexOf(active);
    if (at < 0) return step > 0 ? (enabled[0] ?? -1) : (enabled.at(-1) ?? -1);
    const next = Math.min(enabled.length - 1, Math.max(0, at + step));
    return enabled[next] ?? -1;
  };

  /* closing by any road: a disabled trigger closes its list */
  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  /* while open: a press outside closes with no change and goes on to what it hit (the menus'
     rule, question 6); a scroll the person makes of anything that holds the trigger closes it, as
     the system popup does (question 7; the list's own scroll does not count); the window losing
     focus closes it. While the list is open the trigger takes the scrolling keys and a press
     outside closes it first, so the wheel and a finger drag that starts on the trigger are the
     person's roads to a scroll: after either, a scroll that moves the trigger closes it. A scroll
     the page makes itself leaves the list on its trigger (place()'s autoUpdate follows it), and
     the trigger's new place is where the next one is measured from: the focus scroll that brings a
     clipped trigger into view on the press that opens it, a panel's first layout and its scroll
     anchoring, a smooth scroll from PageDown still running (the keyboard verifier's pass 1,
     finding 5: a list opened within about 100 ms of Format options laying out, or during such a
     scroll, closed by itself about 14 ms later). The place is read at the scroll events, never at
     the wheel: a browser scrolls on its compositor and hands the page a wheel with only passive
     listeners after the scroll has moved the trigger (read in Format options at 1440 by 600, the
     wheel's target was the section the trigger had left). Any scroll that leaves nothing of the
     trigger in the window or in the box that holds it closes the list: a touch scroll fires no
     wheel, and a list that followed its trigger out of view stood pinned at the window's edge over
     other fields, where a tap changed a field the person could not see (the dropdown round's last
     visual pass, F2: at 390 a finger drag from the open Line type trigger left the list over Drop
     shadow with its trigger below the window; in the Share card at 390 by 560 the list stood over
     the dialog's title with its trigger 95 px above the window) */
  useEffect(() => {
    if (!open || trigger === null) return undefined;
    const opened = trigger.getBoundingClientRect();
    let at = { top: opened.top, left: opened.left };
    /* the person turned the wheel outside the list, or put a finger on the trigger, since it opened */
    let wheeled = false;
    const onDown = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (list.current?.contains(target)) return;
      if (trigger?.contains(target)) {
        /* a finger down on the open trigger that moves scrolls what holds it */
        if ((event as PointerEvent).pointerType === 'touch') wheeled = true;
        return;
      }
      const element = target instanceof Element ? target : target.parentElement;
      const wrapping = element?.closest('label');
      if (wrapping != null && trigger !== null && wrapping.contains(trigger))
        labelPressAt.current = Date.now();
      setOpen(false);
    };
    const onWheel = (event: Event) => {
      if (event.target instanceof Node && list.current?.contains(event.target)) return;
      wheeled = true;
    };
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (list.current?.contains(target)) return;
      if (target !== document && !target.contains(trigger)) return;
      const now = trigger.getBoundingClientRect();
      const moved = Math.abs(now.top - at.top) > 0.5 || Math.abs(now.left - at.left) > 0.5;
      if ((wheeled && moved) || clippedWhole(trigger, now)) setOpen(false);
      else at = { top: now.top, left: now.left };
    };
    const onWindowBlur = () => setOpen(false);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('wheel', onWheel, { capture: true, passive: true });
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('wheel', onWheel, { capture: true });
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [open, trigger]);

  /* The list's own pointer: bound natively once, so its events stop at the list before React's
     root sees them (3.4). A press keeps the focus on the trigger and a popover that closes on blur
     open; a click chooses and is cancelled, so a label around the dropdown does not click the
     trigger again; the pointer's movement over a row makes it the active option; an entry cancels
     the plate a tooltip anchor around the dropdown scheduled, and the movement never reaches it. */
  useEffect(() => {
    const element = list.current;
    if (element === null) return undefined;
    const rowOf = (target: EventTarget | null): HTMLElement | null =>
      target instanceof Element ? target.closest<HTMLElement>('[role="option"]') : null;
    const indexOf = (row: HTMLElement): number => Number(row.dataset.index ?? -1);
    const onPress = (event: Event) => {
      event.stopPropagation();
      if (event.type === 'mousedown') event.preventDefault();
    };
    const onOver = (event: Event) => {
      event.stopPropagation();
      hideTooltip();
    };
    const onMove = (event: MouseEvent) => {
      event.stopPropagation();
      if (event.movementX === 0 && event.movementY === 0) return;
      const row = rowOf(event.target);
      if (row === null || row.getAttribute('aria-disabled') === 'true') return;
      latest.current.setActive(indexOf(row));
    };
    const onClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const row = rowOf(event.target);
      if (row === null || row.getAttribute('aria-disabled') === 'true') return;
      latest.current.choose(indexOf(row));
    };
    element.addEventListener('pointerdown', onPress);
    element.addEventListener('mousedown', onPress);
    element.addEventListener('mouseover', onOver);
    element.addEventListener('mousemove', onMove);
    element.addEventListener('click', onClick);
    return () => {
      element.removeEventListener('pointerdown', onPress);
      element.removeEventListener('mousedown', onPress);
      element.removeEventListener('mouseover', onOver);
      element.removeEventListener('mousemove', onMove);
      element.removeEventListener('click', onClick);
    };
  }, []);

  /* the active option stays in view inside the list's own scroll (never scrollIntoView, which
     may scroll the panel under the trigger and close the list) */
  useLayoutEffect(() => {
    const element = list.current;
    if (!open || placed === null || element === null || active < 0) return;
    const row = element.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (row === null) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < element.scrollTop) element.scrollTop = top - 4;
    else if (bottom > element.scrollTop + element.clientHeight)
      element.scrollTop = bottom - element.clientHeight + 4;
  }, [open, placed, active]);

  const tipAnchor = tipProps(tip ?? { name: label });

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    tipAnchor.onKeyDown(event);
    if (disabled) return;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    const { key, altKey } = event;
    if (!open) {
      switch (key) {
        case 'ArrowDown':
        case 'Enter':
        case ' ':
          handled();
          openAt(startIndex());
          return;
        case 'ArrowUp':
          if (altKey) return;
          handled();
          openAt(startIndex());
          return;
        case 'Home':
          handled();
          openAt(enabled[0] ?? -1);
          return;
        case 'End':
          handled();
          openAt(enabled.at(-1) ?? -1);
          return;
        default:
          break;
      }
      if (isPrintable(event) && key !== ' ') {
        handled();
        const from = startIndex();
        openAt(typeAhead(key, from) ?? from);
      }
      return;
    }
    switch (key) {
      case 'ArrowDown':
        handled();
        setActive(moved(1));
        return;
      case 'ArrowUp':
        handled();
        if (altKey) choose(active);
        else setActive(moved(-1));
        return;
      case 'Home':
        handled();
        setActive(enabled[0] ?? -1);
        return;
      case 'End':
        handled();
        setActive(enabled.at(-1) ?? -1);
        return;
      case 'PageDown':
        handled();
        setActive(moved(SELECT_PAGE));
        return;
      case 'PageUp':
        handled();
        setActive(moved(-SELECT_PAGE));
        return;
      case 'Enter':
        handled();
        choose(active);
        return;
      case ' ':
        handled();
        /* a space inside the typing buffer joins the letters ("Anyone w") instead of choosing */
        if (typing()) {
          const match = typeAhead(' ', active);
          if (match !== undefined) setActive(match);
          return;
        }
        choose(active);
        return;
      case 'Escape':
        handled();
        setOpen(false);
        return;
      case 'Tab':
        /* chooses and lets the focus move on: a dialog's Tab trap still sees the key. A choice
           that moved the focus itself keeps it where it went: Share's Add expiration draws the
           expiry field, which takes the focus as it mounts, and the Tab carried it past the field,
           whose blur hid it again (the keyboard verifier's pass 1, finding 6) */
        if (choose(active, true)) {
          const now = document.activeElement;
          if (now !== null && now !== trigger && now !== document.body) event.preventDefault();
        }
        return;
      default:
        break;
    }
    if (isPrintable(event)) {
      handled();
      const match = typeAhead(key, active);
      if (match !== undefined) setActive(match);
    }
  };

  /* Space activates a button on its keyup; the keydown above already opened or chose */
  const onKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ') event.preventDefault();
  };

  const onClick = () => {
    if (disabled) return;
    if (Date.now() - labelPressAt.current < LABEL_CLICK_MS) {
      labelPressAt.current = 0;
      return;
    }
    if (open) {
      setOpen(false);
      return;
    }
    /* Safari does not focus a clicked button, and the keys must reach it */
    trigger?.focus({ preventScroll: true });
    openAt(startIndex());
  };

  const onTriggerFocus = (event: ReactFocusEvent<HTMLButtonElement>) => {
    tipAnchor.onFocus(event);
    hold.onFocus();
  };

  const onTriggerBlur = (event: ReactFocusEvent<HTMLButtonElement>) => {
    tipAnchor.onBlur(event);
    hold.onBlur();
    if (open) setOpen(false);
    onBlur?.();
  };

  /* while open the trigger and any tooltip anchor around it draw no plate over the rows */
  const onMouseEnter = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (open) {
      hideTooltip();
      return;
    }
    tipAnchor.onMouseEnter(event);
  };
  const onMouseMove = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (open) {
      event.stopPropagation();
      return;
    }
    tipAnchor.onMouseMove(event);
  };

  const shown = chosen?.option;
  const words = shown?.label ?? placeholder ?? '';

  return (
    <span className="ts-dropdown">
      <button
        ref={setTrigger}
        type="button"
        role="combobox"
        id={triggerId}
        className={cn(
          'ts-dropdown-trigger',
          size === 'compact' ? 'is-compact' : 'is-field',
          shown === undefined && 'is-placeholder',
          className,
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        aria-label={label}
        aria-labelledby={labelledBy}
        data-control={control}
        value={value}
        disabled={hold.disabled}
        aria-disabled={hold['aria-disabled']}
        autoFocus={autoFocus}
        data-tip={tipAnchor['data-tip']}
        aria-description={tipAnchor['aria-description']}
        onMouseEnter={onMouseEnter}
        onMouseMove={onMouseMove}
        onMouseLeave={tipAnchor.onMouseLeave}
        onMouseDown={tipAnchor.onMouseDown}
        onFocus={onTriggerFocus}
        onBlur={onTriggerBlur}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onClick={onClick}
      >
        {/* the shown words and, in the same grid cell, every label the trigger may show, so the
            widest sets the trigger's width and a choice moves nothing beside it, as the select
            did (the dropdown round's last visual pass, F1: on /decks, Title shrank the sort
            field from 157 to 67 px and the view toggle moved 90 px). The cells draw their words
            as generated content and are hidden from the tree: the trigger's text and its name
            stay the chosen option's */}
        <span className="ts-dropdown-value">
          <span className="ts-dropdown-shown">
            {shown?.icon !== undefined ? (
              <span className="ts-dropdown-icon" aria-hidden="true">
                <Icon name={shown.icon} size={14} />
              </span>
            ) : null}
            {/* a placeholder is no value: a screen reader reads the field's name and an empty
                value, never "Add expiration" as the chosen one (the verifier's finding 4) */}
            <span
              className="ts-dropdown-text"
              aria-hidden={shown === undefined && words !== '' ? true : undefined}
            >
              {words}
            </span>
          </span>
          {sizes.map((size) => (
            <span
              key={`${size.icon ? 'i' : 't'}:${size.label}`}
              className="ts-dropdown-sizer"
              aria-hidden="true"
              data-label={size.label}
              data-icon={size.icon ? '' : undefined}
            />
          ))}
        </span>
        <span className="ts-dropdown-chevron" aria-hidden="true">
          <Icon name="chevron-down" size={14} />
        </span>
      </button>
      {/* named by the field's own label: an aria-labelledby on the trigger read the combobox's
          value ("Restricted") as the list's name, since a referenced combobox gives its value
          (the verifier's finding 3) */}
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label={label}
        aria-labelledby={labelledBy}
        className="ts-dropdown-list pt-float"
        hidden={!open}
        style={open && placed === null ? { visibility: 'hidden' } : undefined}
      >
        {sections.map((section, at) => {
          const headingId = `${base}heading-${at}`;
          const body = section.rows.map(({ option, index }) => {
            const selected = option.value === value;
            const described = option.description !== undefined;
            /* a description is the option's description, never part of its name (finding 4) */
            return (
              <div
                key={`${index}:${option.value}`}
                id={optionId(index)}
                role="option"
                className={cn(
                  'ts-dropdown-option',
                  index === active && 'is-active',
                  described && 'has-description',
                )}
                aria-selected={selected}
                aria-disabled={option.disabled === true ? true : undefined}
                aria-labelledby={described ? `${optionId(index)}-label` : undefined}
                aria-describedby={described ? `${optionId(index)}-description` : undefined}
                data-index={index}
                data-value={option.value}
                data-control={control === undefined ? undefined : `${control}.${option.value}`}
                data-tip={option.label}
              >
                <span className="ts-menu-ic" aria-hidden="true">
                  {selected ? (
                    <span className="ts-menu-check">
                      <Icon name="check" />
                    </span>
                  ) : option.icon !== undefined ? (
                    <Icon name={option.icon} />
                  ) : null}
                </span>
                <span
                  className="ts-menu-label"
                  id={described ? `${optionId(index)}-label` : undefined}
                >
                  {option.label}
                </span>
                {described ? (
                  <span className="ts-dropdown-description" id={`${optionId(index)}-description`}>
                    {option.description}
                  </span>
                ) : null}
              </div>
            );
          });
          /* a separator is no child a listbox may own, so a divider is drawn and hidden from the
             tree. A section with a heading is a group named by it; rows with no heading are the
             listbox's own (a group with no name is announced as an empty group, the verifier's
             finding 4: the first group of the Link dialog and of the person row) */
          const divider = at > 0 ? <div className="ts-menu-divider" aria-hidden="true" /> : null;
          if (section.heading === undefined)
            return (
              <Fragment key={`section-${at}`}>
                {divider}
                {body}
              </Fragment>
            );
          return (
            <div
              key={`section-${at}`}
              role="group"
              className="ts-dropdown-group"
              aria-labelledby={headingId}
            >
              {divider}
              <div id={headingId} className="ts-dropdown-heading" aria-hidden="true">
                {section.heading}
              </div>
              {body}
            </div>
          );
        })}
      </div>
      {name !== undefined ? <input type="hidden" name={name} value={value} /> : null}
    </span>
  );
}

/* the viewer's slot takes this component (select-slot.ts, DROPDOWNS.md 3.13): a change to either
   props type that breaks the fit fails here */
const fitsSlot: ComponentType<SelectSlotProps> = Select;
void fitsSlot;
