/**
 * /home's Speculation Rules (gslides-parity SPEC-4 0.42) as the browser reads them (Chrome and
 * Edge; others ignore the script): `prerender` for /new at `moderate` eagerness, `prefetch` for
 * /decks and /deck/gt-brand, and every page of this origin a link names once the pointer rests on
 * it, because the static page's links are document navigations (docs/SITE.md D13). The text is a
 * constant, so the policy admits the inline element by its hash (server/csp-hashes.ts) where the
 * prerendered page has no nonce to give it.
 */
export const SPECULATION_RULES = {
  prerender: [{ source: 'list', urls: ['/new'], eagerness: 'moderate' }],
  prefetch: [
    { source: 'list', urls: ['/decks', '/deck/gt-brand'] },
    { source: 'document', where: { href_matches: '/*' }, eagerness: 'moderate' },
  ],
} as const;

export const SPECULATION_RULES_JSON = JSON.stringify(SPECULATION_RULES);
