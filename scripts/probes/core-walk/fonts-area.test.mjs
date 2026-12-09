// The face reading of `fonts.catalog.geist` and `fonts.catalog.six-families`. The deploy guard's
// first walk failed both rows on every pass of 2026-12-08 and 9 with "a Geist face loaded false"
// and nothing else, while the rerun passed. The face files answered 404 on a fresh instance (a
// fresh node-server build answered 404 for geist.woff2 until one render had written the packages
// folder, then 200; apps/studio/src/server/fonts.ts). The rows now count the family's faces by
// status, time the reading from the pick and name the fonts route's failed answers.
import { describe, expect, it } from 'vitest';

import { facePath, facePathId, faceReading, faceStatuses } from './areas/fonts.mjs';

const GEIST_FILE = '/fonts/1ac2012c3491/geist/geist.woff2';
const SPACE_GROTESK_FILE = '/fonts/1ac2012c3491/space-grotesk/space-grotesk.woff2';
const OSWALD_FILE = '/fonts/1ac2012c3491/oswald/oswald.woff2';

describe('facePath', () => {
  it('answers the path of a face file or a face stylesheet on any origin', () => {
    expect(facePath(`https://turboslide-abc.vercel.app${GEIST_FILE}`)).toBe(GEIST_FILE);
    expect(facePath('http://localhost:4368/fonts/faces/current/geist.css')).toBe(
      '/fonts/faces/current/geist.css',
    );
  });

  it('answers null for another route or a string that is not a URL', () => {
    expect(facePath('http://localhost:4368/api/render/opener-brand?deck=gt-brand')).toBeNull();
    expect(facePath('http://localhost:4368/assets/InterVariable.woff2')).toBeNull();
    expect(facePath('not a url')).toBeNull();
  });
});

describe('facePathId', () => {
  it('answers the catalog id of a face file and null for a stylesheet or another path', () => {
    expect(facePathId(GEIST_FILE)).toBe('geist');
    expect(facePathId(SPACE_GROTESK_FILE)).toBe('space-grotesk');
    expect(facePathId('/fonts/faces/current/geist.css')).toBeNull();
    expect(facePathId('/fonts/geist.woff2')).toBeNull();
  });
});

describe('faceStatuses', () => {
  it("counts the family's faces by status, quotes or none, and no other family", () => {
    const faces = [
      { family: 'Geist', status: 'error' },
      { family: '"Geist"', status: 'error' },
      { family: 'Geist', status: 'unloaded' },
      { family: 'Geist Mono', status: 'loaded' },
      { family: 'Inter', status: 'loaded' },
    ];
    expect(faceStatuses(faces, 'Geist')).toEqual({ loaded: 0, loading: 0, unloaded: 1, error: 2 });
    expect(faceStatuses(faces, 'Geist Mono')).toEqual({
      loaded: 1,
      loading: 0,
      unloaded: 0,
      error: 0,
    });
  });

  it('answers zero of each for a family the document does not list', () => {
    expect(faceStatuses([], 'Fraunces')).toEqual({ loaded: 0, loading: 0, unloaded: 0, error: 0 });
  });
});

describe('faceReading', () => {
  it('reads a loaded face with its time from the pick', () => {
    const counts = { loaded: 1, loading: 0, unloaded: 1, error: 0 };
    expect(faceReading('Geist', counts, 412)).toBe(
      'a Geist face loaded true 412 ms after the pick (Geist faces: 1 loaded, 1 unloaded)',
    );
  });

  it("names the fonts route's failed answers once each, three at most", () => {
    const counts = { loaded: 0, loading: 0, unloaded: 0, error: 2 };
    const failed = [
      { status: '404', path: GEIST_FILE },
      { status: '404', path: GEIST_FILE },
      { status: '404', path: '/fonts/1ac2012c3491/geist/geist-italic.woff2' },
      { status: 'net::ERR_FAILED', path: '/fonts/1ac2012c3491/fraunces/fraunces.woff2' },
      { status: '500', path: '/fonts/faces/current/fraunces.css' },
    ];
    expect(faceReading('Geist', counts, 8160, failed)).toBe(
      `a Geist face loaded false 8160 ms after the pick (Geist faces: 2 error; the fonts route answered 404 for ${GEIST_FILE}, 404 for /fonts/1ac2012c3491/geist/geist-italic.woff2, net::ERR_FAILED for /fonts/1ac2012c3491/fraunces/fraunces.woff2 and 1 more)`,
    );
  });

  // The answers of the fonts route before the change, on a fresh node-server process that could not
  // see the packages folder (2026-12-09): the dropdown's rows asked for their own faces before the
  // pick, and the browser aborted each file it had an error status for.
  it("names the family's own files first and an aborted file by its status alone", () => {
    const counts = { loaded: 0, loading: 0, unloaded: 2, error: 2 };
    const failed = [
      { status: '404', path: SPACE_GROTESK_FILE },
      { status: 'net::ERR_ABORTED', path: SPACE_GROTESK_FILE },
      { status: '404', path: OSWALD_FILE },
      { status: '404', path: GEIST_FILE },
      { status: 'net::ERR_ABORTED', path: GEIST_FILE },
    ];
    expect(faceReading('Geist', counts, 8552, failed)).toBe(
      `a Geist face loaded false 8552 ms after the pick (Geist faces: 2 unloaded, 2 error; the fonts route answered 404 for ${GEIST_FILE}, 404 for ${SPACE_GROTESK_FILE}, 404 for ${OSWALD_FILE})`,
    );
  });

  it('says none when the document lists no face of the family', () => {
    const counts = { loaded: 0, loading: 0, unloaded: 0, error: 0 };
    expect(faceReading('Fraunces', counts, 8003)).toBe(
      'a Fraunces face loaded false 8003 ms after the pick (Fraunces faces: none)',
    );
  });
});
