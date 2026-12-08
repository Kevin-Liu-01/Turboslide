import { describe, expect, it } from 'vitest';

import { docsHead, type DocsPageData } from './paths';

// A docs page's tab title is the page's title and then the documentation's name. The index page is
// titled with that name, so its tab names it once: from bff840bf4 (2026-10-15) to 2026-12-08 it
// read "Turboslide documentation | Turboslide documentation".

const page = (url: string, title: string): DocsPageData => ({
  url,
  slugs: url.split('/').slice(2),
  title,
  description: 'One sentence.',
  twin: `${url}.md`,
  file: 'page.mdx',
  toc: [],
});

const titles = (head: ReturnType<typeof docsHead>) => {
  const meta: Record<string, string | undefined>[] = head.meta;
  return {
    title: meta.find((m) => m.title !== undefined)?.title,
    og: meta.find((m) => m.property === 'og:title')?.content,
  };
};

describe('docsHead', () => {
  it('names the documentation once on the index page', () => {
    expect(titles(docsHead(page('/docs', 'Turboslide documentation')))).toEqual({
      title: 'Turboslide documentation',
      og: 'Turboslide documentation',
    });
  });

  it("puts the documentation's name after every other page's title", () => {
    expect(titles(docsHead(page('/docs/sharing', 'Sharing and people')))).toEqual({
      title: 'Sharing and people | Turboslide documentation',
      og: 'Sharing and people | Turboslide documentation',
    });
  });

  it('titles a missing page', () => {
    expect(titles(docsHead(undefined)).title).toBe('Not found | Turboslide documentation');
  });
});
