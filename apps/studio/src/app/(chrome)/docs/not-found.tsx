import type { Metadata } from 'next';

import { DocsMiss } from '../../../components/docs/DocsMiss';
import { DOCS_MISS_TITLE } from '../../../docs/paths';

/**
 * The docs miss (docs/POLISH-2.md 5.2): the answer of `notFound()` from a docs page, drawn inside
 * the docs layout with the three closest pages (DocsMiss.tsx). A not-found answer's metadata is
 * the layouts' and then this file's, never the page's (`collectMetadata` in Next 16.5.1's
 * lib/metadata/resolve-metadata.js), and Next adds the noindex (not-found.md).
 */
export const metadata: Metadata = { title: DOCS_MISS_TITLE };

// a default export: the App Router requires one (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function DocsNotFound() {
  return <DocsMiss />;
}
