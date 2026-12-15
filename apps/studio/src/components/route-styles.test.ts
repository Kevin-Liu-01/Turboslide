import { describe, expect, it } from 'vitest';

import { holdStyles, releaseStyles, stylesBetween } from './route-styles';
import type { StyleNode } from './route-styles';

/** A plain element: a tag, attributes, children and the sibling after it. */
type Fake = StyleNode & { attrs: Map<string, string>; kids: Fake[]; next: Fake | null };

function el(tagName: string, kids: Fake[] = [], attrs: Record<string, string> = {}): Fake {
  const node: Fake = {
    tagName,
    attrs: new Map(Object.entries(attrs)),
    kids,
    next: null,
    get nextElementSibling() {
      return node.next;
    },
    getAttribute: (name) => node.attrs.get(name) ?? null,
    setAttribute: (name, value) => void node.attrs.set(name, value),
    removeAttribute: (name) => void node.attrs.delete(name),
    querySelectorAll: () =>
      node.kids.flatMap((kid) => [
        ...(kid.tagName === 'STYLE' ? [kid] : []),
        ...kid.querySelectorAll('style'),
      ]) as Fake[],
  };
  return node;
}

/** Links the nodes as siblings in order. */
function siblings(...nodes: Fake[]): void {
  for (let i = 0; i < nodes.length - 1; i += 1) nodes[i]!.next = nodes[i + 1]!;
}

describe('route styles', () => {
  it('finds the styles between the markers and inside them, and none outside', () => {
    const before = el('STYLE');
    const start = el('TEMPLATE');
    const own = el('STYLE');
    const nested = el('STYLE');
    const page = el('DIV', [el('DIV', [nested])]);
    const end = el('TEMPLATE');
    const after = el('STYLE');
    siblings(before, start, own, page, end, after);
    expect(stylesBetween(start, end)).toEqual([own, nested]);
  });

  it('turns the styles off and gives each one its own media back', () => {
    const plain = el('STYLE');
    const print = el('STYLE', [], { media: 'print' });
    holdStyles([plain, print]);
    expect(plain.getAttribute('media')).toBe('not all');
    expect(print.getAttribute('media')).toBe('not all');
    /* a second hide, as a strict mode double run makes, keeps the first reading */
    holdStyles([plain, print]);
    releaseStyles([plain, print]);
    expect(plain.getAttribute('media')).toBeNull();
    expect(print.getAttribute('media')).toBe('print');
    expect(plain.getAttribute('data-ts-held-media')).toBeNull();
  });

  it('leaves a style it never held alone', () => {
    const screen = el('STYLE', [], { media: 'screen' });
    releaseStyles([screen]);
    expect(screen.getAttribute('media')).toBe('screen');
  });
});
