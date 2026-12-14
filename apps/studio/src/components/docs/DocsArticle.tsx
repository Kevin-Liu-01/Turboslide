import { isValidElement } from 'react';
import type { ReactNode } from 'react';

import { SITE } from '@turboslide/theme/brand/site';

import { twinUrl } from '../../docs/paths';
import type { DocsPageData, DocsTocEntry } from '../../docs/paths';
import { neighbours, source } from '../../docs/source';
import type { DocsPage } from '../../docs/source';
import { Keyed } from '../site/Keyed';
import { SiteIcon } from '../site/SiteIcon';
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

/**
 * The key words of a page's title drawn in the site accent (Keyed.tsx), as every site page's head
 * draws its own: the front page's.
 */
const TITLE_KEYS: Readonly<Record<string, readonly string[]>> = {
  '/docs': ['documentation'],
};

/** The pages a generator writes (the action reference, the shortcuts and the grammar): no edit link. */
const GENERATED_FILES = /^(?:reference\/|shortcuts\.mdx$|agents\/grammar\.mdx$)/;

/** The page tools' words: Copy Page is a button (Title Case), the others are links. */
const TOOL_WORDS = {
  group: 'Page tools',
  markdown: 'View as Markdown',
  edit: 'Edit this page',
  report: 'Report an issue',
  previous: 'Previous',
  next: 'Next',
  pager: 'Previous and next page',
} as const;

/**
 * A docs page in the Workbench reference (docs/SITE.md section 6; plan E.3): the header (the
 * title at the Title step, the description as the lead, nothing else: no tool row between the
 * lead and the body, no capital label above the title), the article's body in the MDX components,
 * then the on this page column (the numbered h2 entries with the current one in ink, then the page
 * tools: Copy Page, View as Markdown, Edit this page, Report an issue), then previous and next on
 * a hair rule. The three are one grid (docs.css): from 1280 px the column sits beside the article
 * and stays in view; under it the tools move under the article and the entries leave.
 *
 * A server component (docs/REBUILD.md 4.3 item 12; hardening HR-PC#5, PERF-11): the page's body
 * chunk is loaded here and drawn into the prerender, and its on this page entries go to the
 * column as words. The browser runs the column, Copy Page and the body's two handlers alone.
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
    <div className="ts-docs-page" data-control="docs.page" data-page={data.url}>
      <article className="ts-docs-article">
        <header className="ts-docs-head">
          <h1 className="ts-docs-title t-title">
            <Keyed text={data.title} keys={TITLE_KEYS[data.url] ?? []} />
          </h1>
          {data.description === '' ? null : (
            <p className="ts-docs-lead t-lead">{data.description}</p>
          )}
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
              <span className="t-label site-label">
                <SiteIcon name="arrow-left" />
                {TOOL_WORDS.previous}
              </span>
              <span className="ts-docs-pager-title">
                {navName(previous.url, previous.data.title)}
              </span>
            </PathLink>
          )}
          {next === undefined ? null : (
            <PathLink to={next.url} className="ts-docs-pager-link is-next" data-control="docs.next">
              <span className="t-label site-label">
                {TOOL_WORDS.next}
                <SiteIcon name="arrow-right" />
              </span>
              <span className="ts-docs-pager-title">{navName(next.url, next.data.title)}</span>
            </PathLink>
          )}
        </nav>
      )}
    </div>
  );
}

/**
 * The front page's three facts under its lead (plan E.6), counted from the page tree, never
 * typed: the written pages, the reference pages the generator writes from the action table, and
 * the Markdown copy every page has.
 */
function Facts() {
  const pages = source.getPages();
  const reference = pages.filter((page) => page.slugs[0] === 'reference' && page.slugs.length > 1);
  const written = pages.filter((page) => page.slugs[0] !== 'reference');
  return (
    <ul className="ts-docs-facts t-small" data-control="docs.facts">
      <li>
        <b className="pt-num">{written.length}</b> articles
      </li>
      <li>
        <b className="pt-num">{reference.length}</b> reference pages made from the action table
      </li>
      <li>A Markdown copy of every page</li>
    </ul>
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
 * The page tools (plan E.3; D5 of the brief: no tool row before the content): Copy Page with its
 * menu of the agents' addresses, the Markdown twin, the source file on GitHub (not for a page a
 * generator writes) and a new issue named after the page. Each carries its solid icon.
 */
function PageTools({ data }: { data: DocsPageData }) {
  return (
    <div
      className="ts-docs-tools t-small"
      role="group"
      aria-label={TOOL_WORDS.group}
      data-control="docs.tools"
    >
      <CopyPage twin={data.twin} reference={data.slugs[0] === 'reference'} />
      <a className="ts-docs-tool" href={data.twin} data-control="docs.markdown">
        <SiteIcon name="document-text" />
        {TOOL_WORDS.markdown}
      </a>
      {GENERATED_FILES.test(data.file) ? null : (
        <a
          className="ts-docs-tool"
          href={`${REPOSITORY_CONTENT}/${data.file}`}
          target="_blank"
          rel="noopener"
          data-control="docs.edit"
        >
          <SiteIcon name="pencil-square" />
          {TOOL_WORDS.edit}
        </a>
      )}
      <a
        className="ts-docs-tool"
        href={`${SITE.repository}/issues/new?title=${encodeURIComponent(`Docs: ${data.title}`)}`}
        target="_blank"
        rel="noopener"
        data-control="docs.report"
      >
        <SiteIcon name="chat-bubble-left-right" />
        {TOOL_WORDS.report}
      </a>
    </div>
  );
}
