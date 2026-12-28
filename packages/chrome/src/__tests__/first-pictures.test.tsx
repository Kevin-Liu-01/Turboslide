import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FirstPictures, firstPictures } from '../FirstPictures';

// The strip's first cards ask for their pictures with the document, each only where the first
// screen shows it.
const picture = (name: string) =>
  `<section><img src="/a/${name}.jpg?a=1&amp;b=2" alt=""></section>`;

describe("the pictures of the strip's first cards", () => {
  it('are asked for where their card is on the first screen', () => {
    const cards = [{ html: picture('one') }, {}, { html: '' }, { html: picture('four') }];
    expect(firstPictures(cards)).toEqual([
      {
        href: '/a/one.jpg?a=1&b=2',
        media: '(min-width: 901px) and (min-height: 84px), (max-width: 719px) and (min-width: 9px)',
      },
      {
        href: '/a/four.jpg?a=1&b=2',
        media:
          '(min-width: 901px) and (min-height: 375px), (max-width: 719px) and (min-width: 435px)',
      },
    ]);
  });

  it('names the small copy the card draws, once per picture', () => {
    const html =
      '<img src="/a/full.png" width="1600" data-thumb="/a/small.webp" data-thumb-w="400" alt="">';
    expect(firstPictures([{ html }, { html }])).toMatchObject([
      { href: '/a/full.png', srcSet: '/a/small.webp 400w, /a/full.png 1600w', sizes: '224px' },
    ]);
    expect(firstPictures([{ html: '<img src="data:image/png;base64,AA" alt="">' }])).toEqual([]);
  });

  it('are in the HTML the server sends, at the priority of the stage picture', () => {
    const html = renderToString(<FirstPictures cards={[{ html: picture('one') }]} />);
    expect(html).toMatch(/<link [^>]*rel="preload"[^>]*>/);
    expect(html).toContain('fetchPriority="high"');
  });
});
