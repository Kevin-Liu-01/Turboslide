import { describe, expect, it } from 'vitest';

import { SITE } from '@turboslide/theme/brand/site';

import { ABOUT_META, FAQ_META, FEATURES_META, HOME_META, siteHead } from './meta';

// Every site page's head names its address at the public origin, as the canonical link and as
// og:url. /home wrote its own head until 2026-12-08 and named no canonical address; its route
// calls siteHead now (routes/-home-css.test.ts reads that).

describe('siteHead', () => {
  it.each([HOME_META, FEATURES_META, FAQ_META, ABOUT_META])(
    'names the address of $path',
    (page) => {
      const head = siteHead(page, '/site.css');
      const url = `${SITE.origin()}${page.path}`;
      expect(head.links).toContainEqual({ rel: 'canonical', href: url });
      expect(head.meta).toContainEqual({ property: 'og:url', content: url });
      expect(head.meta).toContainEqual({ title: page.title });
      expect(head.meta).toContainEqual({ name: 'description', content: page.description });
    },
  );
});
