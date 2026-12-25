import { isValidElement } from 'react';
import type { ReactNode } from 'react';

import { SITE } from '@turboslide/theme/brand/site';

import { twinUrl } from '../../docs/paths';
import type { DocsPageData, DocsTocEntry } from '../../docs/paths';
import { neighbours, source } from '../../docs/source';
import type { DocsPage } from '../../docs/source';
import { Keyed } from '../site/Keyed';
import { CopyPage } from './CopyPage';
import { DocsBody } from './DocsBody';
import { navName } from './DocsSidebar';
import { DocsToc } from './DocsToc';
import { DOCS_COMPONENTS } from './mdx';
import { PathLink } from './PathLink';

/** A page's plain data: its address, its words, its twin, its file and its on this page entries. */
export function pageData(page: DocsPage, toc: DocsTocEntry[] = []): DocsPageData {
  return {
    url: page.url,
    slugs: page.slugs,
    title: page.data.title,
    description: page.data.description ?? '',
    twin: twinUrl(page.slugs),
    file: page.path,
    toc,
  };
}

const REPOSITORY_CONTENT = `${SITE.repository}/edit/main/apps/studio/content/docs`;

/** The key words of a page's title, drawn in the room's colour (Keyed.tsx). */
const TITLE_KEYS: Readonly<Record<string, readonly string[]>> = {
  '/docs': ['documentation'],
};

/** The pages a generator writes (the action reference, the shortcuts and the grammar): no edit link. */
const GENERATED_FILES = /^(?:reference\/|shortcuts\.mdx$|agents\/grammar\.mdx$)/;

/** The page tools' words: Copy Page is a button, the others are links. */
const TOOL_WORDS = {
  group: 'Page tools',
  markdown: 'View as Markdown',
  edit: 'Edit this page',
  report: 'Report an issue',
  previous: 'Previous',
  next: 'Next',
  pager: 'Previous and next page',
} as const;

/** The front page's facts, counted from the pages of this build. */
function Facts() {
  const pages = source.getPages();
  const reference = pages.filter((page) => page.slugs[0] === 'reference' && page.slugs.length > 1);
  const written = pages.filter((page) => page.slugs[0] !== 'reference');
  return (
    <ul className="ts-docs-facts" data-control="docs.facts">
      <li>
        <b>{written.length}</b> articles
      </li>
      <li>
        <b>{reference.length}</b> reference pages made from the action table
      </li>
      <li>A Markdown copy of every page</li>
    </ul>
  );
}

/**
 * A docs page: one solid surface on the room, with the article (its title, its description, the
 * body in the MDX components), beside it from 1280 px the on this page entries and the page tools
 * (Copy Page, View as Markdown, Edit this page, Report an issue), then the previous and the next
 * page. Under 1280 px the tools move under the article and the entries leave (docs.css).
 *
 * A server component: the page's body is loaded here and drawn into the prerender, and its on this
 * page entries go to the column as words. The browser runs the column, Copy Page and the body's
 * two handlers alone.
 */
export async function DocsArticle({ page }: { page: DocsPage }) {
  const { body: Body, toc } = await page.data.load();
  const data = pageData(
    page,
    toc
      .filter((item) => item.depth <= 3)
      .map((item) => ({ url: item.url, title: plainText(item.title), depth: item.depth })),
  );
  const { previous, next } = neighbours(data.url);
  return (
    <div className="ts-docs-page pt-surface" data-control="docs.page" data-page={data.url}>
      <article className="ts-docs-article">
        <header className="ts-docs-head">
          <h1 className="ts-docs-title">
            <Keyed text={data.title} keys={TITLE_KEYS[data.url] ?? []} />
          </h1>
          {data.description === '' ? null : <p className="ts-docs-lead">{data.description}</p>}
          {data.url === '/docs' ? <Facts /> : null}
        </header>
        <DocsBody>
          <Body components={DOCS_COMPONENTS} />
        </DocsBody>
      </article>
      <div className="ts-docs-aside">
        <DocsToc key={data.url} toc={data.toc} />
        <PageTools data={data} />
      </div>
      {previous === undefined && next === undefined ? null : (
        <nav className="ts-docs-pager" aria-label={TOOL_WORDS.pager}>
          {previous === undefined ? (
            <span />
          ) : (
            <PathLink
              to={previous.url}
              className="ts-docs-pager-link is-previous"
              data-control="docs.previous"
            >
              <span className="ts-docs-pager-way">{TOOL_WORDS.previous}</span>
              <span className="ts-docs-pager-title">
                {navName(previous.url, previous.data.title)}
              </span>
            </PathLink>
          )}
          {next === undefined ? null : (
            <PathLink to={next.url} className="ts-docs-pager-link is-next" data-control="docs.next">
              <span className="ts-docs-pager-way">{TOOL_WORDS.next}</span>
              <span className="ts-docs-pager-title">{navName(next.url, next.data.title)}</span>
            </PathLink>
          )}
        </nav>
      )}
    </div>
  );
}

/** The words of an entry's title, which the MDX compiler hands over as a string or an element. */
function plainText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(plainText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return plainText(node.props.children);
  return '';
}

/**
 * The page tools: Copy Page with its menu of the agents' addresses, the Markdown twin, the source
 * file on GitHub (not for a page a generator writes) and a new issue named after the page.
 */
function PageTools({ data }: { data: DocsPageData }) {
  return (
    <div
      className="ts-docs-tools"
      role="group"
      aria-label={TOOL_WORDS.group}
      data-control="docs.tools"
    >
      <CopyPage twin={data.twin} reference={data.slugs[0] === 'reference'} />
      <a className="pt-ib ts-docs-tool" href={data.twin} data-control="docs.markdown">
        {TOOL_WORDS.markdown}
      </a>
      {GENERATED_FILES.test(data.file) ? null : (
        <a
          className="pt-ib ts-docs-tool"
          href={`${REPOSITORY_CONTENT}/${data.file}`}
          target="_blank"
          rel="noopener"
          data-control="docs.edit"
        >
          {TOOL_WORDS.edit}
        </a>
      )}
      <a
        className="pt-ib ts-docs-tool"
        href={`${SITE.repository}/issues/new?title=${encodeURIComponent(`Docs: ${data.title}`)}`}
        target="_blank"
        rel="noopener"
        data-control="docs.report"
      >
        {TOOL_WORDS.report}
      </a>
    </div>
  );
}
