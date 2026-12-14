/// <reference types="next/image-types/global" />

// Module shapes for the asset imports Turbopack resolves (next.config.ts `turbopack.rules`): a
// `?raw` import is the file's text, a font import is its public URL under /_next/static/media,
// and a stylesheet import is a side effect under noUncheckedSideEffectImports. A picture import
// is Next's static image (`.src` is its URL), typed by the reference above, which next-env.d.ts
// also carries once `next dev` or `next build` has written it.
declare module '*?raw' {
  const text: string;
  export default text;
}
declare module '*.woff2' {
  const href: string;
  export default href;
}
declare module '*.css';
