import { preload } from 'react-dom';

/**
 * Starts a face with the HTML (SPEC-3 9.2 G1): a `<link rel="preload" as="font">` in the head, so
 * no request waits for a stylesheet and the face's metric matched fallback covers its swap. The
 * address is the file's import, which Turbopack answers with the same hashed path the stylesheet's
 * `url()` names (measured on the asset test, 2026-12-14). A layout or a page calls it while it
 * renders; React writes each address once.
 */
export function preloadFont(href: string): void {
  preload(href, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
}
