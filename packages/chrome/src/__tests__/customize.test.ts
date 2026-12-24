// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { arrangeTools, lookNow, orderTools, resetLook, setLook } from '../customize';
import {
  DEFAULT_LOOK,
  INSPECTOR_FROM_PX,
  LOOK_BOOT_STATEMENT,
  LOOK_STORAGE,
  readLook,
  stampLook,
} from '../look';
import type { Look } from '../look';

const root = document.documentElement;
const clear = () => {
  for (const name of root.getAttributeNames()) root.removeAttribute(name);
  localStorage.clear();
};
afterEach(() => {
  resetLook();
  clear();
});

/** Every choice of a look, one at a time. */
const LOOKS: Partial<Look>[] = [
  {},
  { colour: 'hue', hue: 36, strength: 1.4 },
  { colour: 'hue', hue: 0 },
  { colour: 'grey' },
  { strength: 0.4 },
  { corners: 'soft' },
  { corners: 'square' },
  { size: 'compact' },
  { text: 'small' },
  { text: 'large' },
  { menus: 'row' },
  { tools: 'bottom' },
  { slides: 'right' },
  { slides: 'bottom' },
  { inspector: 'left' },
  { lastEdit: 'words' },
  { hiddenTools: ['toolbar.print'], toolOrder: ['toolbar.undo'] },
];

/** The root as a statement leaves it. */
function stamped(run: () => void): { attributes: string; style: string } {
  root.removeAttribute('style');
  run();
  const attributes = root
    .getAttributeNames()
    .filter((name) => name.startsWith('data-ui-'))
    .map((name) => `${name}=${root.getAttribute(name) ?? ''}`);
  const style = [...root.style].map((name) => `${name}:${root.style.getPropertyValue(name)}`);
  return { attributes: attributes.sort().join(), style: style.sort().join() };
}

describe('the look', () => {
  it.each(LOOKS)('is stamped before the first paint as the module stamps it: %o', (change) => {
    const saved = JSON.stringify({ ...DEFAULT_LOOK, ...change });
    localStorage.setItem(LOOK_STORAGE, saved);
    const boot = stamped(() => (0, eval)(LOOK_BOOT_STATEMENT));
    for (const name of root.getAttributeNames()) root.removeAttribute(name);
    expect(boot).toEqual(stamped(() => stampLook(readLook(saved))));
  });

  it.each([
    'null',
    '[]',
    '7',
    '{',
    '{"hue":"red","strength":1e9,"corners":"pointed","colour":"hue"}',
  ])('reads %s the same way in the boot statement and the module', (saved) => {
    localStorage.setItem(LOOK_STORAGE, saved);
    const boot = stamped(() => (0, eval)(LOOK_BOOT_STATEMENT));
    for (const name of root.getAttributeNames()) root.removeAttribute(name);
    expect(boot).toEqual(stamped(() => stampLook(readLook(saved))));
  });

  it('keeps the inspector its column only on a window with room for it', () => {
    const boot = (width: number, look: Partial<Look>): boolean => {
      window.innerWidth = width;
      localStorage.setItem(LOOK_STORAGE, JSON.stringify(look));
      (0, eval)(LOOK_BOOT_STATEMENT);
      return root.hasAttribute('data-boot-panel');
    };
    expect(boot(INSPECTOR_FROM_PX, {})).toBe(true);
    expect(boot(INSPECTOR_FROM_PX - 1, {})).toBe(false);
    expect(boot(INSPECTOR_FROM_PX, { inspectorOpen: 'asked' })).toBe(false);
  });

  it('is kept as it changes, and Reset forgets it', () => {
    setLook({ corners: 'square' });
    expect(readLook(localStorage.getItem(LOOK_STORAGE)).corners).toBe('square');
    expect(root.style.getPropertyValue('--ts-round')).toBe('0');
    resetLook();
    expect(lookNow()).toEqual(DEFAULT_LOOK);
    expect(localStorage.getItem(LOOK_STORAGE)).toBeNull();
    expect(root.style.getPropertyValue('--ts-round')).toBe('');
  });
});

describe('the toolbar as the person arranged it', () => {
  const tools: { control: string; dividerBefore?: true }[] = [
    { control: 'a' },
    { control: 'b' },
    { control: 'c', dividerBefore: true },
    { control: 'd' },
  ];
  const ids = (list: { control: string }[]) => list.map((each) => each.control).join('');

  it('leaves the hidden ones out and keeps the dividers of the product’s order', () => {
    const shown = arrangeTools(tools, { hiddenTools: ['a'], toolOrder: [] });
    expect(ids(shown)).toBe('bcd');
    expect(shown[1]?.dividerBefore).toBe(true);
  });

  it('draws an order of one’s own without dividers', () => {
    const shown = arrangeTools(tools, { hiddenTools: [], toolOrder: ['d', 'a', 'b', 'c'] });
    expect(ids(shown)).toBe('dabc');
    expect(shown.some((each) => each.dividerBefore)).toBe(false);
  });

  it('puts a tool the order does not know after the one it follows', () => {
    expect(ids(orderTools(tools, ['d', 'b', 'a']))).toBe('dbca');
    expect(ids(orderTools(tools, ['c', 'b']))).toBe('acdb');
    expect(ids(orderTools(tools, ['gone']))).toBe('abcd');
  });
});
