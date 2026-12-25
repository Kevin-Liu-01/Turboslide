import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from 'react';
import { useEffect, useId, useRef } from 'react';

import { HoldButton, useFocusHold } from './FocusHold';
/* the base glyphs alone (hardening HR-PC#2): the editor registers the whole set as it loads */
import { Icon } from './icons-base';
import { cn } from './lib/cn';
import { useLayer } from './Layer';
import { useMountEffect } from './lib/useMountEffect';
import { DIALOGS } from './menus/dialog-words';
import { menusKey } from './place';
import { hideTooltipUntilInput, tipProps } from './Tooltip';

import './Dialog.css';

/**
 * The one window of the interface: a paper card over a scrim, `role="dialog"` named by its title,
 * with a focus trap, Escape to close, Enter to run the default button (outside a textarea), the
 * dismissive button first and the confirming button last, and the focus returned to the element
 * that opened it. On a phone the same card is a sheet from the bottom edge. Every dialog of
 * `dialogs/` is one of these.
 *
 * A modal card closes on Escape wherever the focus sits in the page, through a document listener
 * while it is mounted, because a focused button can leave the document (Download's OK becomes Done
 * when a run completes). When the actions row changes and the focus has left the card, the
 * confirming button takes it, so Enter and Escape keep working. Enter runs the default button only
 * when the field under the caret did not handle the key itself (`defaultPrevented`): Background's
 * hex field applies its colour on Enter and the same key must not also run Done.
 *
 * `role="alertdialog"` is the confirm of a destructive act (ConfirmDialog.tsx): it has no default
 * button, so Enter acts on the focused button alone and never reaches an outer card's default, the
 * solid button's tooltip names no key, and the card is described by its lead and its body.
 */
export type DialogAction = {
  label: string;
  onClick: () => void;
  /** the confirming button: the one solid button, Enter runs it */
  primary?: boolean;
  /** draws the confirming button soft, for a window whose ink button is in its body (Share) */
  quiet?: boolean;
  disabled?: boolean;
  /** one sentence for the tooltip */
  doc?: string;
  control?: string;
  /**
   * The button takes the focus on open instead of the first field.
   */
  autoFocus?: boolean;
};

export type DialogProps = {
  title: string;
  /** `alertdialog` for the confirm of a destructive act: no default button (see above) */
  role?: 'dialog' | 'alertdialog';
  /** a second line under the title */
  lead?: string;
  onClose: () => void;
  /** the buttons, dismissive first */
  actions?: ReadonlyArray<DialogAction>;
  /** adds a dismissive Cancel before the actions (the dialogs that write); an information dialog has Done alone */
  cancel?: boolean;
  /** the word on the added dismissive button */
  cancelLabel?: string;
  /** the width in px on a window wide enough for it; 480 unless set. A phone draws a sheet */
  width?: number;
  /** the data-control id of the card */
  control?: string;
  className?: string;
  /**
   * false draws the card as a floating box with no scrim and no focus trap, at the place the
   * caller's class names, and leaves focus where it is: the one prompt of SPEC-3 7.2 (the name
   * prompt) uses it so the person typing keeps the caret and the menu bar. Esc still closes it and Enter still runs the primary button from inside it.
   */
  modal?: boolean;
  children?: ReactNode;
  /**
   * One sentence under the buttons, in titanium: the reason the primary action is disabled. Drawn as `<control>.reason` when the dialog has a
   * control id.
   */
  footnote?: string;
};

/**
 * The title with each address in a box of its own (`.ts-dialog-address`), so a confirm that names
 * a person ("Remove access for review-guest@example.test?") moves the address to the next line
 * whole instead of breaking it at its hyphen; an address longer than the line wraps inside its
 * box. The text, and so the accessible name, is unchanged.
 */
export function titleWords(title: string): ReactNode {
  const parts = title.split(/(\S+@\S+)/);
  if (parts.length === 1) return title;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="ts-dialog-address">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/* a `summary` is focusable by the browser without a tabindex, so the trap counts it too */
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Where the focus goes when a dialog closes:
 * the element that opened it while it is still in the document, else, for a dialog a menu row
 * opened (the row left with its menu), the menubar button of that row's menu, so a keyboard user
 * lands where the menu was and not on the page body. The names leave with their panel, so there
 * it is the Menus key the panel hung from. Null when none exists.
 */
export function focusReturnTarget(
  opener: HTMLElement | null,
  menuRow: string | null = null,
): HTMLElement | null {
  if (opener !== null && opener.isConnected && opener !== document.body) return opener;
  const row = menuRow ?? opener?.getAttribute('data-menu-item') ?? null;
  if (row === null) return null;
  const menu = row.split('.')[0];
  if (menu === undefined || menu === '') return null;
  return document.querySelector<HTMLElement>(`[data-control="menubar.${menu}"]`) ?? menusKey();
}

/* the menu row activated last and when (Menu.tsx `activate` notes it): a menu unmounts its rows
   in the same render that mounts the dialog its row opened, so the dialog's mount reads the body
   as the active element and the row's id is the only trace of where the focus came from */
let activatedRow: { id: string; at: number } | null = null;
const ACTIVATION_GRACE_MS = 1_000;

/** Records the menu row that just ran, for the dialog it opens (item 65). */
export function noteMenuRowActivated(id: string): void {
  activatedRow = { id, at: Date.now() };
}

/** The menu row that ran within the last second, else null. */
export function recentMenuRow(): string | null {
  if (activatedRow === null || Date.now() - activatedRow.at > ACTIVATION_GRACE_MS) return null;
  return activatedRow.id;
}

/**
 * The focusable elements inside a root, in document order, that a Tab can reach: an element
 * inside a closed `details` (past its summary) is one the browser skips, and a trap that counted
 * it as the last element never saw the focus reach it, so Tab from the summary left the card.
 */
export function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) =>
      el.getAttribute('aria-hidden') !== 'true' &&
      !el.hidden &&
      /* an inert subtree takes no focus: a closed confirm's exit copy inside its dialog (Layer.ts) */
      el.closest('[inert]') === null &&
      !insideClosedDetails(el, root),
  );
}

/** True when an element sits inside a closed `details` below the root, past that details' summary. */
function insideClosedDetails(el: HTMLElement, root: HTMLElement): boolean {
  let node: HTMLElement | null = el.parentElement;
  let child: HTMLElement = el;
  while (node !== null && node !== root) {
    if (node instanceof HTMLDetailsElement && !node.open) {
      const summary = node.querySelector(':scope > summary');
      if (summary === null || (child !== summary && !summary.contains(child))) return true;
    }
    child = node;
    node = node.parentElement;
  }
  return false;
}

/* every element of a card that can hold the focus, enabled or not: the neighbours of the focused
   control are read from it before a write disables them or a row takes them away */
const HOLDERS =
  'button, [href], input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';

/** The control that holds the focus in a card, with the controls after and before it, nearest first. */
type HeldFocus = {
  el: HTMLElement;
  after: HTMLElement[];
  before: HTMLElement[];
};

/** Reads the control at `el` and its neighbours in the card's document order. */
function heldFocusIn(root: HTMLElement, el: HTMLElement): HeldFocus {
  const after: HTMLElement[] = [];
  const before: HTMLElement[] = [];
  for (const each of root.querySelectorAll<HTMLElement>(HOLDERS)) {
    if (each === el) continue;
    if (el.compareDocumentPosition(each) & Node.DOCUMENT_POSITION_FOLLOWING) after.push(each);
    else before.unshift(each);
  }
  return { el, after, before };
}

/** True when the element can take the focus now: in the card, enabled, shown, reachable by Tab. */
function takesFocus(el: HTMLElement, root: HTMLElement): boolean {
  return (
    el.isConnected &&
    root.contains(el) &&
    el.matches(FOCUSABLE) &&
    !el.matches('input[type="hidden"]') &&
    el.getAttribute('aria-hidden') !== 'true' &&
    !el.hidden &&
    !insideClosedDetails(el, root)
  );
}

/**
 * Where a focus the page body took goes back to in a modal card: the same control while it is in the
 * card and takes the focus; else the nearest control after it in document order that does (for a
 * row that left, the next row's first control or the next section's), else the nearest before it;
 * else the card itself. Never Close, and never a button of the actions row (Done, Cancel) for a
 * control of the body, since the next Space or Enter there closes the dialog; never a control
 * outside the card. The old way, the control at the lost control's index in the Tab order read
 * before the write and applied to the shorter list the write left, landed on Done.
 */
function focusLandingIn(root: HTMLElement, held: HeldFocus | null): HTMLElement {
  if (held !== null && takesFocus(held.el, root)) return held.el;
  const fromActions = held !== null && held.el.closest('.ts-dialog-actions') !== null;
  const fits = (each: HTMLElement) =>
    takesFocus(each, root) &&
    each.closest('.ts-dialog-x') === null &&
    (fromActions || each.closest('.ts-dialog-actions') === null);
  if (held === null) return focusableIn(root).find(fits) ?? root;
  return held.after.find(fits) ?? held.before.find(fits) ?? root;
}

/** Under this width a window's title takes the smaller size. */
const SMALL_WINDOW_PX = 480;

export function Dialog({
  title,
  role = 'dialog',
  lead,
  onClose,
  actions = [],
  cancel = false,
  cancelLabel = DIALOGS.cancel.label,
  width = 480,
  control,
  className,
  modal = true,
  footnote,
  children,
}: DialogProps) {
  const card = useRef<HTMLDivElement>(null);
  /* the scrim with its card, or the floating card, in the dialog layer of the stacking scale: the
     browser's top layer through popover="manual", never showModal(), so a menu, a select list or
     a snackbar raised from the dialog stays above it and takes the pointer; the Tab trap and aria-modal below stay the dialog's own. On close the scrim
     and the card leave an exit copy that fades out (Layer.ts, Dialog.css) */
  const layer = useRef<HTMLDivElement>(null);
  useLayer(layer, { layer: 'dialog', exit: true });
  const opener = useRef<HTMLElement | null>(null);
  /* the menu row that opened this dialog, when a menu did (item 65): the focus returns to its
     menubar button, since the row itself left with the menu */
  const openerRow = useRef<string | null>(null);
  const titleId = useId();
  const leadId = useId();
  const bodyId = useId();
  const alert = role === 'alertdialog';
  /* a confirm is described by its lead and by the sentence of its body, which names what goes */
  const describedBy =
    [lead === undefined ? null : leadId, alert ? bodyId : null]
      .filter((id) => id !== null)
      .join(' ') || undefined;
  const primary = actions.find((action) => action.primary);
  const rows: DialogAction[] = cancel
    ? [
        {
          label: cancelLabel,
          onClick: onClose,
          doc: DIALOGS.cancel.doc,
          /* a dialog with a control id names its Cancel `<control>.cancel`, so a driver can read it */
          ...(control === undefined ? {} : { control: `${control}.cancel` }),
        },
        ...actions,
      ]
    : [...actions];

  /* focus the first field or button on open; on close, back to the opener (a floating card
     leaves focus where it is, and returns it only if it took it) */
  useMountEffect(() => {
    /* a plate over the opener leaves as the card opens, and the focus the close returns to the
       opener draws none */
    hideTooltipUntilInput();
    if (!modal) {
      return () => {
        hideTooltipUntilInput();
        focusReturnTarget(opener.current, openerRow.current)?.focus();
      };
    }
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openerRow.current = recentMenuRow();
    const el = card.current;
    if (el) {
      /* the marked control first (an action with `autoFocus`), else the first field or button */
      const marked = el.querySelector<HTMLElement>('[data-autofocus]');
      const first = marked ?? focusableIn(el).find((each) => !each.closest('.ts-dialog-x'));
      (first ?? el).focus();
      if (first instanceof HTMLInputElement && first.dataset.select === 'all') first.select();
    }
    return () => {
      hideTooltipUntilInput();
      focusReturnTarget(opener.current, openerRow.current)?.focus();
    };
  });

  /* the trap: Tab and Shift+Tab cycle inside the card; nothing under the scrim takes focus */
  useEffect(() => {
    if (!modal) return undefined;
    const onFocusIn = (event: FocusEvent) => {
      const el = card.current;
      if (!el || !(event.target instanceof Node) || el.contains(event.target)) return;
      const first = focusableIn(el)[0];
      (first ?? el).focus();
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [modal]);

  /* the focus never rests on the page body while a modal card is open: a control that held it
     and leaves the document (a person's row after Remove access, a request after Approve) or
     takes the disabled attribute drops it to the body with no element to receive a key, and from
     the body the editor's keys acted on the slide behind the card. A control the person pressed keeps the focus through its
     own write (FocusHold.tsx), so the drop is a control that left or one a site disabled for
     another reason. After the render that dropped it, the focus goes where focusLandingIn says:
     the same control, else its nearest neighbour after it, never Done or Close, scrolled into
     view. The card
     keeps the control that holds the focus with its neighbours, read again at each change while
     it is in the card, so a row that leaves is followed by what stood after it. The window
     losing focus keeps the active element, so it is no drop.
     Two signals start the check. Chromium sends a focusout with no related target as the control
     leaves. Firefox sends no focusout and no blur when the focused element leaves the document,
     so the card also watches its own tree and the disabled and hidden attributes in it, and
     checks after each change.
     The check runs in a task of its own, after the task that changed the card. A browser moves
     the focus in steps: the old control's focusout, then the new control's focus, with the page
     body as the active element between them, and the microtasks a listener queues run in that
     gap. A control that changes the card as it loses the focus (the Share expiry field hides,
     a dropdown trigger that kept the focus through its write takes the disabled attribute,
     Image by URL shows its preview) made a check in the gap read the body and move the focus,
     and the browser then dropped the person's Tab, Shift+Tab or click. After the task the move has ended: the focus is on
     the control it reached, or on the body when a control dropped it. */
  const held = useRef<HeldFocus | null>(null);
  useEffect(() => {
    const el = card.current;
    if (!modal || !el) return undefined;
    const hold = (target: EventTarget | null) => {
      if (target instanceof HTMLElement && target !== el && el.contains(target))
        held.current = heldFocusIn(el, target);
    };
    /* the control the card focused as it opened (the first field, an autoFocus field) took the
       focus before this effect listened, so it is read here; unread, a drop from it went to the
       first control, Close */
    hold(document.activeElement);
    const onIn = (event: FocusEvent) => hold(event.target);
    const restore = () => {
      if (!el.isConnected) return;
      const now = document.activeElement;
      if (now !== null && now !== document.body) return;
      const target = focusLandingIn(el, held.current);
      /* the ring shows where the focus went: Firefox draws none for a focus a script moves after
         the browser's confirmation closed */
      target.focus({ preventScroll: true, focusVisible: true });
      /* a control below the body's visible part comes into view, the least scroll that shows it */
      if (
        target !== el &&
        document.activeElement === target &&
        typeof target.scrollIntoView === 'function'
      )
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    let timer = 0;
    const check = () => {
      const now = held.current;
      if (now !== null && now.el.isConnected && el.contains(now.el)) hold(now.el);
      if (timer !== 0) return;
      timer = window.setTimeout(() => {
        timer = 0;
        restore();
      }, 0);
    };
    /* a focus move in flight: the old control's focusout named the control the focus goes to and
       that control's focus has not come yet. Outside one, a change of the card that dropped the
       focus (a row that left after its write) is restored in the observer's own microtask, right
       after the render that dropped it, so no task runs with the focus on the body (DD-fix#9: the
       focus sat on the body for a sampled moment after Approve); inside one, the task above waits
       for the move to end (final pass 2, F1) */
    let moving = false;
    const onOut = (event: FocusEvent) => {
      if (event.relatedTarget !== null) {
        moving = true;
        return;
      }
      check();
    };
    const onAnyIn = () => {
      moving = false;
    };
    const changes = new MutationObserver(() => {
      check();
      const now = document.activeElement;
      if (!moving && (now === null || now === document.body)) restore();
    });
    changes.observe(el, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden'],
    });
    el.addEventListener('focusin', onIn);
    el.addEventListener('focusout', onOut);
    document.addEventListener('focusin', onAnyIn, true);
    return () => {
      window.clearTimeout(timer);
      changes.disconnect();
      el.removeEventListener('focusin', onIn);
      el.removeEventListener('focusout', onOut);
      document.removeEventListener('focusin', onAnyIn, true);
    };
  }, [modal]);

  /* Escape closes a modal card wherever the focus sits (cycle 2, b3 R19 and b4 FR1): the card's
     own handler takes a key pressed inside it, so this listener acts only on a key pressed with
     the focus outside the card, on the body after a focused button left the document. A key some
     card already handled (`defaultPrevented`) is left alone: the app hydrates `document`, so
     React's stopPropagation cannot stop this listener on the same node, and a confirm nested in
     this card (Share's Remove access, Profile's Delete account) has already left the document
     when it runs, its target outside this card. The floating form leaves the focus in the page
     on purpose and keeps Escape to the card, so the person typing can still end a text session
     with it. */
  useEffect(() => {
    if (!modal) return undefined;
    const onDocumentEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const el = card.current;
      if (el && event.target instanceof Node && el.contains(event.target)) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onDocumentEscape);
    return () => document.removeEventListener('keydown', onDocumentEscape);
  }, [modal, onClose]);

  /* the focus follows the actions row: when a run completes the confirming button is replaced
     (Download's OK becomes Done) or disabled and the browser drops the focus to the body; the
     card then gives it to the confirming button, else the first control, so Enter and Escape
     keep working (cycle 2, b3 R19 part b, F-share-copy's Escape after Copy link) */
  const actionsKey = rows
    .map((action) => `${action.label}${action.disabled === true ? '!' : ''}`)
    .join('|');
  useEffect(() => {
    if (!modal) return;
    const el = card.current;
    if (!el) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== el && el.contains(active)) return;
    const list = focusableIn(el);
    const confirming = alert ? undefined : list.find((each) => each.hasAttribute('data-default'));
    (confirming ?? list.find((each) => !each.closest('.ts-dialog-x')) ?? el).focus();
  }, [modal, actionsKey, alert]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === 'Tab') {
      /* a control inside that kept the Tab for itself (a dropdown whose choice put the focus in
         the field it opened, Select.tsx) is not wrapped around */
      if (!modal || event.defaultPrevented) return;
      const el = card.current;
      if (!el) return;
      const list = focusableIn(el);
      const first = list[0];
      const last = list[list.length - 1];
      if (first === undefined || last === undefined) return;
      const active = document.activeElement;
      /* the focus on an element the list does not count (the card itself, a summary's open
         content that closed): the next Tab lands on the card's first or last element */
      const outside = !(active instanceof HTMLElement) || !list.includes(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if (event.key === 'Enter' && alert) {
      /* a confirm has no default button: the browser clicks the focused button, and an outer
         card (Share, Profile) never reads the key as its own default */
      event.stopPropagation();
      return;
    }
    if (event.key === 'Enter' && primary !== undefined && !primary.disabled) {
      /* a field that handled Enter itself (the hex field applies its colour) is not also the
         default button's trigger; the default button reads the state of the next render */
      if (event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLTextAreaElement) return;
      if (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement) return;
      if (target instanceof HTMLElement && target.getAttribute('role') === 'menuitem') return;
      event.preventDefault();
      primary.onClick();
    }
  };

  const onScrim = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  const size: CSSProperties & Record<'--ts-dialog-w', string> = { '--ts-dialog-w': `${width}px` };
  return (
    <div
      ref={layer}
      className={cn(modal ? 'ts-dialog-scrim' : 'ts-dialog-float', 'ts-chrome')}
      role="presentation"
      onMouseDown={modal ? onScrim : undefined}
    >
      <div
        ref={card}
        className={cn(
          'ts-dialog pt-window',
          (alert || width < SMALL_WINDOW_PX) && 'is-small',
          !modal && 'is-float',
          className,
        )}
        role={role}
        aria-modal={modal ? 'true' : undefined}
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1}
        style={size}
        data-control={control}
        onKeyDown={onKeyDown}
      >
        <div className="ts-dialog-head">
          <h2 id={titleId} className="ts-dialog-title">
            {titleWords(title)}
          </h2>
          <button
            type="button"
            className="pt-ib pt-icon ts-dialog-x"
            aria-label="Close"
            data-control={control === undefined ? undefined : `${control}.close`}
            onClick={onClose}
            {...tipProps({ name: 'Close', key: 'Esc' })}
          >
            <Icon name="close" />
          </button>
        </div>
        {lead !== undefined ? (
          <p id={leadId} className="ts-dialog-lead">
            {lead}
          </p>
        ) : null}
        <div id={alert ? bodyId : undefined} className="ts-dialog-body pt-scroll">
          {children}
        </div>
        {rows.length > 0 || (footnote !== undefined && footnote !== '') ? (
          <div className="ts-dialog-actions">
            {footnote !== undefined && footnote !== '' ? (
              <p
                className="ts-dialog-footnote"
                data-control={control === undefined ? undefined : `${control}.reason`}
              >
                {footnote}
              </p>
            ) : null}
            {rows.map((action) => (
              /* a button pressed for a run that disables it keeps the focus (FocusHold.tsx) */
              <HoldButton
                key={action.label}
                className={cn(
                  'pt-ib ts-dialog-btn',
                  action.primary && !action.quiet ? 'is-solid' : 'is-text is-soft',
                )}
                disabled={action.disabled}
                data-control={action.control}
                data-default={action.primary ? '' : undefined}
                data-autofocus={action.autoFocus ? '' : undefined}
                onClick={action.onClick}
                {...tipProps({
                  name: action.label,
                  ...(action.doc === undefined ? {} : { doc: action.doc }),
                  ...(action.primary && !alert ? { key: 'Enter' } : {}),
                })}
              >
                <span className="pt-lb">{action.label}</span>
              </HoldButton>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A labelled field row of a dialog: the label over the control. */
export function DialogField({
  label,
  hint,
  doc,
  children,
  className,
}: {
  label: string;
  hint?: string;
  /** one sentence for the field's tooltip; the hint, else the label, when absent */
  doc?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label
      className={cn('ts-dialog-field', className)}
      {...tipProps({ name: label, ...((doc ?? hint) === undefined ? {} : { doc: doc ?? hint }) })}
    >
      <span className="ts-dialog-field-label">{label}</span>
      {children}
      {hint !== undefined ? <span className="ts-dialog-hint">{hint}</span> : null}
    </label>
  );
}

/**
 * A check row of a dialog: the box, then the words. A box disabled while it holds the focus (the
 * write its own Space started) keeps the focus with `aria-disabled` and takes no toggle until it
 * is enabled again.
 */
export function DialogCheck({
  label,
  checked,
  onChange,
  control,
  doc,
  disabled = false,
  asSwitch = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  control?: string;
  doc?: string;
  disabled?: boolean;
  /** the words first and a switch at the end of the row, for a choice that applies at once */
  asSwitch?: boolean;
}) {
  const hold = useFocusHold(disabled);
  return (
    <label
      className={cn('ts-dialog-check', asSwitch && 'is-switch', disabled && 'is-disabled')}
      {...tipProps({ name: label, ...(doc === undefined ? {} : { doc }) })}
    >
      <input
        type="checkbox"
        className={asSwitch ? 'pt-switch' : undefined}
        checked={checked}
        disabled={hold.disabled}
        aria-disabled={hold['aria-disabled']}
        data-control={control}
        onFocus={hold.onFocus}
        onBlur={hold.onBlur}
        /* an ignored toggle: the box is controlled, so React puts its checked state back */
        onChange={(event) => {
          if (!disabled) onChange(event.target.checked);
        }}
      />
      {asSwitch ? null : <span className="pt-check-box ts-dialog-check-box" aria-hidden="true" />}
      <span className="ts-dialog-check-words">{label}</span>
    </label>
  );
}

/** A radio row of a dialog. */
export function DialogRadio<T extends string>({
  name,
  options,
  value,
  onChange,
  control,
}: {
  name: string;
  options: ReadonlyArray<{ value: T; label: string; doc?: string }>;
  value: T;
  onChange: (value: T) => void;
  control?: string;
}) {
  return (
    <div className="ts-dialog-radios" role="radiogroup" aria-label={name}>
      {options.map((option) => (
        <label
          key={option.value}
          className="ts-dialog-radio"
          {...tipProps({
            name: option.label,
            ...(option.doc === undefined ? {} : { doc: option.doc }),
          })}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            data-control={control === undefined ? undefined : `${control}.${option.value}`}
            onChange={() => onChange(option.value)}
          />
          <span className="pt-check-box is-radio" aria-hidden="true" />
          <span className="ts-dialog-check-words">{option.label}</span>
        </label>
      ))}
    </div>
  );
}

/** A row of tabs at the top of a dialog body (Presentations | Upload, Link | Embed). */
export function DialogTabs<T extends string>({
  tabs,
  value,
  onChange,
  control,
}: {
  tabs: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  control?: string;
}) {
  return (
    <div className="pt-seg ts-dialog-tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          className={cn('pt-ib', value === tab.value && 'is-on')}
          data-control={control === undefined ? undefined : `${control}.${tab.value}`}
          onClick={() => onChange(tab.value)}
          {...tipProps({ name: tab.label })}
        >
          <span className="pt-lb">{tab.label}</span>
        </button>
      ))}
    </div>
  );
}
