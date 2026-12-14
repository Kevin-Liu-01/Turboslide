import { describe, expect, it } from 'vitest';

import { SITE } from '@turboslide/theme/brand/site';

import { docsMetadata, twinUrl, type DocsPageData } from './paths';

// A docs page's tab title is the page's title and then the documentation's name. The index page is
// titled with that name, so its tab names it once: from bff840bf4 (2026-10-15) to 2026-12-08 it
// read "Turboslide documentation | Turboslide documentation".

const page = (url: string, title: string): DocsPageData => {
  const slugs = url.split('/').slice(2);
  return {
    url,
    slugs,
    title,
    description: 'One sentence.',
    twin: twinUrl(slugs),
    file: 'page.mdx',
    toc: [],
  };
};

const titles = (metadata: ReturnType<typeof docsMetadata>) => ({
  title: metadata.title,
  og: metadata.openGraph?.title,
});

describe('docsMetadata', () => {
  it('names the documentation once on the index page', () => {
    expect(titles(docsMetadata(page('/docs', 'Turboslide documentation')))).toEqual({
      title: 'Turboslide documentation',
      og: 'Turboslide documentation',
    });
  });

  it("puts the documentation's name after every other page's title", () => {
    expect(titles(docsMetadata(page('/docs/sharing', 'Sharing and people')))).toEqual({
      title: 'Sharing and people | Turboslide documentation',
      og: 'Sharing and people | Turboslide documentation',
    });
  });

  it('titles a missing page', () => {
    expect(docsMetadata(undefined).title).toBe('Not found | Turboslide documentation');
  });

  // Next replaces `openGraph` as a whole object (page-parts/site-metadata.ts), so the page's card
  // keeps the site's name and picture beside its own title, address and type.
  it("gives the canonical address, the markdown twin and the page's card over the site's", () => {
    const metadata = docsMetadata(page('/docs/editor/slides', 'Slides'));
    const url = `${SITE.origin()}/docs/editor/slides`;
    expect(metadata.description).toBe('One sentence.');
    expect(metadata.alternates).toEqual({
      canonical: url,
      types: { 'text/markdown': '/docs/editor/slides.md' },
    });
    expect(metadata.openGraph).toMatchObject({
      siteName: SITE.name,
      type: 'article',
      url,
      description: 'One sentence.',
    });
    const images = metadata.openGraph?.images;
    expect(Array.isArray(images) ? images.length : 0).toBe(1);
  });
});
