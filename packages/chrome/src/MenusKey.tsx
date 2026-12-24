import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { useEditorShell } from './editor-shell-context';
import { Icon } from './icons';
import { Menu } from './Menu';
import { menusWithAccessKeys } from './MenuBar';
import { PHONE_WIDTH } from './place';
import { visibleMenus } from './menus/model';
import type { Menu as MenuData, MenuItem } from './menus/model';
import { tipProps } from './Tooltip';

/**
 * The band's Menus key (docs/redesign/WASH.md 6): it opens the panel that holds every menu
 * (MenuBar.tsx). A phone has no room for two plates side by side, so there the key opens the menus
 * as the rows of one menu, each row's submenu holding that menu's rows. The key leaves the band
 * while Customize > Menus puts the names in a row (TitleRow.css), except on a phone.
 */

/** The id of the phone's one menu; the key names it in `aria-controls` while it is mounted. */
export const MENUS_KEY_MENU_ID = 'ts-menu-menus';

/** The menus as the rows of one menu: each menu a row whose submenu is its own rows. */
export function menusAsRows(menus: ReadonlyArray<MenuData>): MenuItem[] {
  return menus.map((menu) => ({
    id: `menus.${menu.id}`,
    label: menu.label,
    status: 'now',
    items: menu.items,
  }));
}

export function MenusKey() {
  const shell = useEditorShell();
  const { menuContext, runItem, menuOpen, setMenuOpen } = shell;
  const key = useRef<HTMLButtonElement>(null);
  /* the phone's one menu; elsewhere the shell's own open menu says whether the panel is up */
  const [rowsOpen, setRowsOpen] = useState(false);
  const pressed = useRef(false);
  const open = rowsOpen || menuOpen !== null;
  const rows = useMemo(
    () => menusAsRows(visibleMenus(menuContext, menusWithAccessKeys())),
    [menuContext],
  );
  const toggle = (byKey: boolean) => {
    if (open) {
      setRowsOpen(false);
      setMenuOpen(null);
    } else if (window.innerWidth < PHONE_WIDTH) setRowsOpen(true);
    else setMenuOpen(visibleMenus(menuContext, menusWithAccessKeys())[0]?.id ?? 'file', byKey);
  };
  return (
    <>
      <button
        ref={key}
        type="button"
        className="pt-ib pt-icon ts-menus-key"
        data-control="toolbar.menus"
        aria-label="Menus"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={rowsOpen ? MENUS_KEY_MENU_ID : undefined}
        /* a mouse press opens the panel in its own task, and the held back default keeps the press
           from the open plate's outside press; a touch and the keyboard open on the click */
        onPointerDown={(event) => {
          if (event.pointerType === 'touch' || event.button !== 0) return;
          event.preventDefault();
          pressed.current = true;
          flushSync(() => toggle(false));
        }}
        onClick={(event) => {
          const press = pressed.current;
          pressed.current = false;
          if (press && event.detail > 0) return;
          /* a click with no press count is the keyboard's */
          toggle(event.detail === 0);
        }}
        {...tipProps({ name: 'Menus', doc: 'File, Edit, View, Insert and the other menus' })}
      >
        <Icon name="bars-3" />
      </button>
      {rowsOpen && key.current ? (
        <Menu
          items={rows}
          context={menuContext}
          label="Menus"
          anchor={{ kind: 'element', element: key.current }}
          placement="below"
          returnFocusTo={key.current}
          onSelect={(item) => {
            setRowsOpen(false);
            runItem(item, key.current);
          }}
          onClose={() => setRowsOpen(false)}
          /* the grids a row opens (shapes, a table's size, layouts), which close the menu on a pick */
          renderDynamic={(item, options) =>
            shell.renderDynamicSubmenu(item, { ...options, onPicked: () => setRowsOpen(false) })
          }
          id={MENUS_KEY_MENU_ID}
        />
      ) : null}
    </>
  );
}
