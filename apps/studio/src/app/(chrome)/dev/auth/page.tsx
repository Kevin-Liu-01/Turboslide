import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { AuthGallery } from '../../../../page-parts/auth-gallery';

/**
 * The auth plate's gallery, /dev/auth (docs/POLISH-2.md 4.6, C19; page-parts/auth-gallery.tsx
 * carries the page). Local only: 404 unless `TURBOSLIDE_LOCAL_OPEN=1`, the process is not on a
 * deployment (no `VERCEL`) and the request names a loopback host, so a deployment never draws it.
 */
export const metadata: Metadata = { title: 'Sign in states', robots: { index: false } };

const LOOPBACK: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Whether this process may draw the gallery: a checkout opened on purpose, on a loopback host. */
async function galleryOpen(): Promise<boolean> {
  if (process.env.TURBOSLIDE_LOCAL_OPEN !== '1') return false;
  if (process.env.VERCEL !== undefined && process.env.VERCEL !== '') return false;
  const host = (await headers()).get('host') ?? '';
  try {
    return LOOPBACK.has(new URL(`http://${host}`).hostname);
  } catch {
    return false;
  }
}

async function Gallery() {
  if (!(await galleryOpen())) notFound();
  return <AuthGallery />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function GalleryRoute() {
  return (
    <Suspense fallback={null}>
      <Gallery />
    </Suspense>
  );
}
