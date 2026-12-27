import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { useEditorShell } from './editor-shell-context';
import { cn } from './lib/cn';
import { useMenusLayout } from './customize';
import { Menu } from './Menu';
import type { MenuCloseReason } from './Menu';
import { AIM_HOLD_MS, aimsAt } from './menu-aim';
import type { AimPoint } from './menu-aim';
import { assignAccessKeys, tooltipKey } from './menus/keys';
import { DIVIDER } from './menus/context';
import { MENUS, visibleItems, visibleMenus } from './menus/model';
import type { Menu as MenuData, MenuContext, MenuId, MenuItem } from './menus/model';
import { menusKey } from './place';
import { tipProps } from './Tooltip';
import { usePlate } from './usePlate';

import './MenuBar.css';

/**
 * The menus (docs/redesign/WASH.md 6). By default they live in one panel behind the band's Menus
 * key: the menu names down the left and the open menu beside them. Customize > Menus puts the names
 * back in a row under the band. Both are one `role="menubar"` with one tab stop and the same names,
 * ids and keys: the arrows of the bar's direction move between the names, Enter or the arrow toward
 * the plate opens, a mouse press opens (a touch on the click), and while a menu is open hovering
 * another name switches to it, unless the pointer is on its way to the open menu (menu-aim.ts).
 * Escape closes and returns the focus, Tab closes and leaves, and the access keys open a menu from
 * anywhere through `shell.setMenuOpen` (useEditorKeys.ts).
 */
export type MenuBarProps = {
  className?: string;
};

/** The gap between the band's Menus key and the panel. */
const PANEL_GAP = 12;

/** How many positions of the pointer the safe triangle reads. */
const TRAIL_POINTS = 4;

/**
 * A menu title's sentence, its accessible description (docs/REBUILD.md section 9 decision 5): the
 * first rows the menu shows in this context, so a reader learns what is inside before opening it.
 */
function menuSentence(menu: MenuData, context: MenuContext): string {
  const rows = visibleItems(menu.items, { context }).filter((item) => item.id !== DIVIDER);
  const first = rows.slice(0, 3).map((item) => item.label);
  if (first.length === 0) return `The ${menu.label} menu`;
  const rest = rows.length - first.length;
  return rest > 0
    ? `Holds ${first.join(', ')} and ${rest} more`
    : `Holds ${first.slice(0, -1).join(', ')}${first.length > 1 ? ' and ' : ''}${first.at(-1)}`;
}

let withAccessKeys: ReadonlyArray<MenuData> | null = null;

/**
 * The menus with their rows' access keys assigned once: the table is static, and assigning the
 * keys over every row on each render was 21 ms of a slide change at 4x CPU (the slide motion round).
 */
export function menusWithAccessKeys(): ReadonlyArray<MenuData> {
  withAccessKeys ??= MENUS.map((menu) => ({ ...menu, items: assignAccessKeys(menu.items) }));
  return withAccessKeys;
}

export function MenuBar({ className }: MenuBarProps) {
  const shell = useEditorShell();
  const { menuOpen, setMenuOpen, menuByKey, menuContext, platform, runItem } = shell;
  const panel = useMenusLayout() === 'panel';
  /* the panel of names, a plate of its own hung from the Menus key; state, so the open menu's plate
     is drawn beside it in the commit that mounts it */
  const [names, setNames] = useState<HTMLElement | null>(null);
  /* the menus a role can use (SPEC-3 13.4, 09 2.3): Edit, Format, Slide, Arrange and Extensions
     are absent below editor; Insert shows a commenter its Comment row */
  const menus = useMemo(() => visibleMenus(menuContext, menusWithAccessKeys()), [menuContext]);
  const titles = useRef(new Map<MenuId, HTMLButtonElement>());
  const [focusId, setFocusId] = useState<MenuId>('file');
  /* the plate opened from the keyboard focuses its first row; from the pointer it does not */
  const viaKeyboard = useRef(false);
  /* counts the entries from the keyboard: the plate stays mounted from menu to menu */
  const [entry, setEntry] = useState(0);
  /* the title a mouse press opened or closed: the click that ends the same press does nothing */
  const pressed = useRef<MenuId | null>(null);

  const indexOf = useCallback((id: MenuId) => menus.findIndex((menu) => menu.id === id), [menus]);

  const open = useCallback(
    (id: MenuId, keyboard: boolean) => {
      viaKeyboard.current = keyboard;
      if (keyboard) setEntry((n) => n + 1);
      setFocusId(id);
      setMenuOpen(id);
    },
    [setMenuOpen],
  );

  const step = useCallback(
    (from: MenuId, delta: -1 | 1, keepOpen: boolean) => {
      const at = indexOf(from);
      const next = menus[(at + delta + menus.length) % menus.length];
      if (next === undefined) return;
      setFocusId(next.id);
      if (keepOpen) open(next.id, true);
      else titles.current.get(next.id)?.focus();
    },
    [indexOf, menus, open],
  );

  /* while a plate is open the title of the open menu is the one in the tab order */
  useEffect(() => {
    if (menuOpen !== null) setFocusId(menuOpen);
  }, [menuOpen]);

  /* the Menus key pressed from the keyboard opens the panel into its first menu's rows, and Escape
     goes back to the key; read before the open menu's plate mounts beside the names */
  const opening = panel && menuOpen !== null && names === null;
  useLayoutEffect(() => {
    if (opening) viaKeyboard.current = menuByKey === true;
  }, [opening, menuByKey]);

  /* the pointer's last positions while a menu is open: a move from a name to the plate beside it
     crosses other names, and those do not take the menu */
  const trail = useRef<AimPoint[]>([]);
  const aim = useRef(0);
  useEffect(() => {
    if (menuOpen === null) return undefined;
    trail.current = [];
    const onMove = (event: PointerEvent) => {
      trail.current.push({ x: event.clientX, y: event.clientY });
      if (trail.current.length > TRAIL_POINTS) trail.current.shift();
    };
    document.addEventListener('pointermove', onMove, true);
    return () => {
      document.removeEventListener('pointermove', onMove, true);
      window.clearTimeout(aim.current);
    };
  }, [menuOpen]);
  const aiming = (): boolean => {
    const from = trail.current[0];
    const to = trail.current.at(-1);
    const plate = menuOpen === null ? null : document.getElementById(`ts-menu-${menuOpen}`);
    if (from === undefined || to === undefined || plate === null) return false;
    return aimsAt(from, to, plate.getBoundingClientRect());
  };

  const next = panel ? 'ArrowDown' : 'ArrowRight';
  const previous = panel ? 'ArrowUp' : 'ArrowLeft';
  const into = panel ? 'ArrowRight' : 'ArrowDown';

  const onTitleKey = (menu: MenuData) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    switch (event.key) {
      case next:
        event.preventDefault();
        step(menu.id, 1, !panel && menuOpen !== null);
        return;
      case previous:
        event.preventDefault();
        step(menu.id, -1, !panel && menuOpen !== null);
        return;
      case into:
      case 'Enter':
      case ' ':
        event.preventDefault();
        open(menu.id, true);
        return;
      case 'Home':
        event.preventDefault();
        setFocusId(menus[0]?.id ?? 'file');
        titles.current.get(menus[0]?.id ?? 'file')?.focus();
        return;
      case 'End': {
        event.preventDefault();
        const last = menus[menus.length - 1]?.id ?? 'help';
        setFocusId(last);
        titles.current.get(last)?.focus();
        return;
      }
      case 'Escape':
        if (menuOpen !== null) {
          event.preventDefault();
          setMenuOpen(null);
          /* the names leave with the panel, so its key takes the focus */
          if (panel) menusKey()?.focus();
        }
        return;
      default:
        break;
    }
  };

  const onClose = (reason: MenuCloseReason) => {
    setMenuOpen(null);
    if (reason === 'tab') {
      /* Tab closes everything and leaves the bar */
      titles.current.get(focusId)?.blur();
      /* the browser's own Tab then goes on from the panel's key */
      if (panel) menusKey()?.focus();
    }
    /* Escape on a menu the pointer opened returns focus to the stage, not to the title, so no
       ring stays on the menu bar (docs/archive/rounds/PRODUCT.md section 2 rank 29; audit-seller 31); a menu the
       keyboard opened keeps the ARIA pattern and returns to its title */
    if (reason === 'escape' && viaKeyboard.current && panel) menusKey()?.focus();
    if (reason === 'escape' && !viaKeyboard.current) {
      titles.current.get(focusId)?.blur();
      document.querySelector<HTMLElement>('.ts-stage, .pt-stagewrap')?.focus();
    }
  };

  const onSelect = (item: MenuItem, anchor: HTMLElement | null) => {
    runItem(item, anchor);
  };

  /* the arrows out of the open plate: a row switches menus; beside the panel, Left goes back to the
     name the plate belongs to */
  const onNavigate = (from: MenuId) => (direction: -1 | 1) => {
    if (!panel) step(from, direction, true);
    else if (direction === -1) titles.current.get(from)?.focus();
  };

  const openMenu = menuOpen === null ? undefined : menus.find((menu) => menu.id === menuOpen);
  const openTitle = menuOpen === null ? null : (titles.current.get(menuOpen) ?? null);

  const titleList = (
    <div
      className={cn('ts-menubar-titles', panel && 'pt-window')}
      role="menubar"
      aria-label="Menus"
      aria-orientation={panel ? 'vertical' : 'horizontal'}
    >
      {menus.map((menu) => {
        const isOpen = menuOpen === menu.id;
        const key = tooltipKey(menu.key, platform);
        const tip = tipProps({
          name: `${menu.label} menu`,
          doc: menuSentence(menu, menuContext),
          ...(key === undefined ? {} : { key }),
        });
        const onKey = onTitleKey(menu);
        return (
          <button
            key={menu.id}
            ref={(el) => {
              if (el) titles.current.set(menu.id, el);
              else titles.current.delete(menu.id);
            }}
            type="button"
            role="menuitem"
            className={cn('ts-menubar-title', isOpen && 'is-open')}
            tabIndex={focusId === menu.id ? 0 : -1}
            aria-haspopup="menu"
            aria-expanded={isOpen}
            data-control={`menubar.${menu.id}`}
            data-menu={menu.id}
            /* a mouse or pen opens the menu on the press, committed in the press's own task
                 (docs/REBUILD.md 2.4 E3), and a press on the open title closes it; in the
                 panel one of the menus is always open, so there the press keeps it. The press's
                 default is held back, so no compatibility mousedown reaches the open plate's
                 outside press (Menu.tsx), which would close the menu this press opened. A touch,
                 and a click from the keyboard or assistive technology, still opens on the click. */
            onPointerDown={(event) => {
              if (event.pointerType === 'touch' || event.button !== 0) return;
              event.preventDefault();
              pressed.current = menu.id;
              flushSync(() => {
                if (isOpen && !panel) setMenuOpen(null);
                else open(menu.id, false);
              });
            }}
            onClick={(event) => {
              const press = pressed.current;
              pressed.current = null;
              if (press === menu.id && event.detail > 0) return;
              if (isOpen && !panel) setMenuOpen(null);
              else open(menu.id, false);
            }}
            /* moving across the bar while a menu is open switches menus in the same frame:
                 React gives an enter continuous priority, which renders after the next frame,
                 so the switch is flushed in the event's task */
            onPointerEnter={(event) => {
              if (event.pointerType === 'touch') return;
              window.clearTimeout(aim.current);
              if (menuOpen === null || menuOpen === menu.id) return;
              const title = event.currentTarget;
              if (panel && aiming()) {
                aim.current = window.setTimeout(() => {
                  if (title.matches(':hover')) open(menu.id, false);
                }, AIM_HOLD_MS);
                return;
              }
              flushSync(() => open(menu.id, false));
            }}
            {...tip}
            onKeyDown={(event) => {
              tip.onKeyDown(event);
              onKey(event);
            }}
          >
            <span className="ts-menubar-word">
              {menu.label.slice(0, 1)}
              <span className="ts-menubar-rest">{menu.label.slice(1)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
  /* in the panel the plate hangs from the names; in the row it hangs from the open name */
  const anchor = panel ? names : openTitle;
  const plate =
    openMenu !== undefined && anchor !== null ? (
      <Menu
        items={openMenu.items}
        context={menuContext}
        label={`${openMenu.label} menu`}
        anchor={{ kind: 'element', element: anchor }}
        placement={panel ? 'right' : 'below'}
        returnFocusTo={anchor}
        autoFocus={viaKeyboard.current}
        entry={entry}
        {...(panel ? { keeps: menusKey() } : {})}
        onSelect={(item) => onSelect(item, panel ? menusKey() : openTitle)}
        onClose={onClose}
        onNavigate={onNavigate(openMenu.id)}
        renderDynamic={shell.renderDynamicSubmenu}
        id={`ts-menu-${openMenu.id}`}
      />
    ) : null;

  if (!panel)
    return (
      <nav className={cn('ts-menubar', className)} aria-label="Menus" data-control="menubar">
        {titleList}
        {plate}
      </nav>
    );
  if (menuOpen === null) return null;
  return (
    <>
      <NamesPanel ref={setNames}>{titleList}</NamesPanel>
      {plate}
    </>
  );
}

/** The panel the menu names stand in, hung from the Menus key in the popover layer. */
function NamesPanel({
  ref,
  children,
}: {
  ref: (el: HTMLElement | null) => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const [key] = useState(menusKey);
  usePlate(root, { layer: 'popover', anchor: key, side: 'below', gap: PANEL_GAP, exit: true });
  return (
    <nav
      ref={(el) => {
        root.current = el;
        ref(el);
      }}
      className="ts-menubar is-panel"
      aria-label="Menus"
      data-control="menubar"
    >
      {children}
    </nav>
  );
}
