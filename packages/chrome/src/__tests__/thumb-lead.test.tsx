// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import { LEAD_CARDS } from '../shell-data';
import { Thumb, serverCloneMarkup } from '../Thumb';

// The lead cards (docs/REBUILD.md P1, docs/rebuild/lane-6.md): the sidebar's first cards draw
// their clone in the server's HTML, and a card whose markup has not arrived draws the plate, never
// an empty sheet in the deck's dark paper (the black card of the cold view).
const HTML =
  '<section class="slide is-on" data-slide="s1"><div class="in"><h2>One <a href="https://example.com">link</a></h2>' +
  '<img src="/a/full.png" width="1600" height="900" data-thumb="/a/small.webp" data-thumb-w="400" alt=""></div></section>';

afterEach(cleanup);

function state(container: HTMLElement): string | null {
  return container.querySelector('.ts-thumb')?.getAttribute('data-thumb') ?? null;
}

describe('the lead cards', () => {
  it('covers the first screen of the sidebar', () => {
    expect(LEAD_CARDS).toBe(8);
  });

  it('draws the plate for an item whose markup has not arrived', () => {
    const { container } = render(<Thumb html="" theme="dark" fallbackText="02" near />);
    expect(state(container)).toBe('plate');
    expect(container.querySelector('.ts-sheet.is-clone')).toBeNull();
    expect(container.querySelector('.ts-thumb-plate')?.textContent).toBe('02');
  });

  it('renders a lead clone on the server, and a plain card as the plate', () => {
    const lead = renderToString(<Thumb html={HTML} theme="dark" near serverClone />);
    expect(lead).toContain('data-thumb="clone"');
    expect(lead).toContain('ts-sheet sheet is-clone');
    expect(lead).toContain('<h2>One');
    const plain = renderToString(<Thumb html={HTML} theme="dark" near />);
    expect(plain).toContain('data-thumb="plate"');
    expect(plain).not.toContain('is-clone');
  });

  it('turns links into spans, so the row anchor around the card is not closed early', () => {
    const markup = serverCloneMarkup(HTML);
    expect(markup).not.toMatch(/<a\b/);
    expect(markup).not.toContain('</a>');
    expect(markup).toContain('<span data-link-inert="" href="https://example.com">link</span>');
    const row = document.createElement('div');
    row.innerHTML = `<a class="row" href="#s/s1">${markup}</a><span class="after"></span>`;
    expect(row.querySelectorAll('a.row')).toHaveLength(1);
    expect(row.querySelector('a.row h2')).not.toBeNull();
  });

  it('names the small copy before the parser asks for a file', () => {
    const markup = serverCloneMarkup(HTML);
    expect(markup).toContain('srcset="/a/small.webp 400w, /a/full.png 1600w" sizes="224px"');
    /* a picture without a small copy, or one that already names a srcset, is left alone */
    expect(serverCloneMarkup('<img src="/a/x.png" width="300" alt="">')).toBe(
      '<img src="/a/x.png" width="300" alt="">',
    );
    const named = '<img srcset="/a/s.png 1x" src="/a/x.png" data-thumb="/t" data-thumb-w="400">';
    expect(serverCloneMarkup(named)).toBe(named);
  });
});
