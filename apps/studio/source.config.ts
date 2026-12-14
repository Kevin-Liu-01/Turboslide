import { defineConfig } from 'fumadocs-mdx/config';

/**
 * The docs' MDX options (docs/POLISH-2.md 5.1; docs/REBUILD.md 4.3 item 12), which the Vite
 * plugin took until lane 1: no Shiki (code is one ink on its code surface), no image imports, no
 * npm tabs and no code tabs. fumadocs-mdx's Next plugin (next.config.ts) reads this file; the
 * collection itself is declared in src/docs/source.ts through the macro. A framework file: the
 * plugin reads the default export.
 */
// eslint-disable-next-line no-restricted-syntax -- fumadocs-mdx reads the configuration as the default export
export default defineConfig({
  mdxOptions: {
    rehypeCodeOptions: false,
    remarkImageOptions: false,
    remarkNpmOptions: false,
    remarkCodeTabOptions: false,
  },
});
