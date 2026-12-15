import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { useEditorShell } from './editor-shell-context';
import { cn } from './lib/cn';
import { Menu } from './Menu';
import type { MenuCloseReason } from './Menu';
import { assignAccessKeys, tooltipKey } from './menus/keys';
import { DIVIDER } from './menus/context';
import { MENUS, visibleItems, visibleMenus } from './menus/model';
import type { Menu as MenuData, MenuContext, MenuId, MenuItem } from './menus/model';
import { tipProps } from './Tooltip';

import './MenuBar.css';

/**
 * The menu bar (gslides-parity SPEC 1.1, 2.11, 13.1; R01 "Menu bar placement and behaviour",
 * R08 B1 to B6): the ten menus in Google's order, left aligned, 13 px Katagami Text, 12 px of
 * padding per title, 28 px tall, drawing no rule of its own. `role="menubar"` with one tab stop:
 * the titles are `menuitem`s with roving tabindex; Left and Right move between them, Down or Enter
 * opens, a mouse press opens (a touch on the click), and while one is open hovering another title switches menus (R08 B2) as do
 * the arrows from inside the open plate (`onNavigate`). Esc closes and returns focus to the title;
 * Tab closes and leaves. The access keys (Ctrl+Option plus the letter, Alt plus it on Windows)
 * open a menu from anywhere through `shell.setMenuOpen` (useEditorKeys.ts). Every row inside a
 * plate is drawn by Menu.tsx from the model with `assignAccessKeys` applied once per menu.
 */
export type MenuBarProps = {
  className?: string;
};

let withAccessKeys: ReadonlyArray<MenuData> | null = null;

/**
 * The menus with their rows' access keys assigned once. The menu table is static, and the menu
 * bar and the menus key asked for it on every render of the editor: in a show, where every move
 * renders the editor twice, assigning the keys over every row was 21 ms of each move at 4x CPU
 * (the slide motion round). The answer is built on the first call and kept.
 */
/**
 * A menu title's sentence, its accessible description (docs/REBUILD.md section 9 decision 5): the
 * first rows the menu shows in this context, so a reader learns what is inside before opening it.
 */
export function menuSentence(menu: MenuData, context: MenuContext): string {
  const rows = visibleItems(menu.items, { context }).filter((item) => item.id !== DIVIDER);
  const first = rows.slice(0, 3).map((item) => item.label);
  if (first.length === 0) return `The ${menu.label} menu`;
  const rest = rows.length - first.length;
  return rest > 0
    ? `Holds ${first.join(', ')} and ${rest} more`
    : `Holds ${first.slice(0, -1).join(', ')}${first.length > 1 ? ' and ' : ''}${first.at(-1)}`;
}

export function menusWithAccessKeys(): ReadonlyArray<MenuData> {
  withAccessKeys ??= MENUS.map((menu) => ({ ...menu, items: assignAccessKeys(menu.items) }));
  return withAccessKeys;
}

export function MenuBar({ className }: MenuBarProps) {
  const shell = useEditorShell();
  const { menuOpen, setMenuOpen, menuContext, platform, runItem } = shell;
  /* the menus a role can use (SPEC-3 13.4, 09 2.3): Edit, Format, Slide, Arrange and Extensions
     are absent below editor; Insert shows a commenter its Comment row */
  const menus = useMemo(() => visibleMenus(menuContext, menusWithAccessKeys()), [menuContext]);
  const titles = useRef(new Map<MenuId, HTMLButtonElement>());
  const [focusId, setFocusId] = useState<MenuId>('file');
  /* the plate opened from the keyboard focuses its first row; from the pointer it does not */
  const viaKeyboard = useRef(false);
  /* the title a mouse press opened or closed: the click that ends the same press does nothing */
  const pressed = useRef<MenuId | null>(null);

  const indexOf = useCallback((id: MenuId) => menus.findIndex((menu) => menu.id === id), [menus]);

  const open = useCallback(
    (id: MenuId, keyboard: boolean) => {
      viaKeyboard.current = keyboard;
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

  const onTitleKey = (menu: MenuData) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    switch (event.key) {
      case 'ArrowRight':
        event.preventDefault();
        step(menu.id, 1, menuOpen !== null);
        return;
      case 'ArrowLeft':
        event.preventDefault();
        step(menu.id, -1, menuOpen !== null);
        return;
      case 'ArrowDown':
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
    }
    /* Escape on a menu the pointer opened returns focus to the stage, not to the title, so no
       ring stays on the menu bar (docs/archive/rounds/PRODUCT.md section 2 rank 29; audit-seller 31); a menu the
       keyboard opened keeps the ARIA pattern and returns to its title */
    if (reason === 'escape' && !viaKeyboard.current) {
      titles.current.get(focusId)?.blur();
      document.querySelector<HTMLElement>('.ts-stage, .pt-stagewrap')?.focus();
    }
  };

  const onSelect = (item: MenuItem, anchor: HTMLElement | null) => {
    runItem(item, anchor);
  };

  const openMenu = menuOpen === null ? undefined : menus.find((menu) => menu.id === menuOpen);
  const openTitle = menuOpen === null ? null : (titles.current.get(menuOpen) ?? null);

  return (
    <nav className={cn('ts-menubar', className)} aria-label="Menus" data-control="menubar">
      <div className="ts-menubar-titles" role="menubar" aria-label="Menus">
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
                 (docs/REBUILD.md 2.4 E3), and a press on the open title closes it. The press's
                 default is held back, so no compatibility mousedown reaches the open plate's
                 outside press (Menu.tsx), which would close the menu this press opened. A touch,
                 and a click from the keyboard or assistive technology, still opens on the click. */
              onPointerDown={(event) => {
                if (event.pointerType === 'touch' || event.button !== 0) return;
                event.preventDefault();
                pressed.current = menu.id;
                flushSync(() => {
                  if (isOpen) setMenuOpen(null);
                  else open(menu.id, false);
                });
              }}
              onClick={(event) => {
                const press = pressed.current;
                pressed.current = null;
                if (press === menu.id && event.detail > 0) return;
                if (isOpen) setMenuOpen(null);
                else open(menu.id, false);
              }}
              /* moving across the bar while a menu is open switches menus in the same frame:
                 React gives an enter continuous priority, which renders after the next frame,
                 so the switch is flushed in the event's task */
              onPointerEnter={(event) => {
                if (event.pointerType === 'touch') return;
                if (menuOpen !== null && menuOpen !== menu.id)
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
      {openMenu !== undefined && openTitle !== null ? (
        <Menu
          items={openMenu.items}
          context={menuContext}
          label={`${openMenu.label} menu`}
          anchor={{ kind: 'element', element: openTitle }}
          placement="below"
          returnFocusTo={openTitle}
          autoFocus={viaKeyboard.current}
          onSelect={(item) => onSelect(item, openTitle)}
          onClose={onClose}
          onNavigate={(direction) => step(openMenu.id, direction, true)}
          renderDynamic={shell.renderDynamicSubmenu}
          id={`ts-menu-${openMenu.id}`}
        />
      ) : null}
    </nav>
  );
}
