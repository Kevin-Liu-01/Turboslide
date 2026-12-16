import { describe, expect, it } from 'vitest';

import { HERO_POSTER_EAGER, SITE_SCRIPT_LOADER } from './first-paint';

// The two inline scripts of first-paint.ts, run as the browser runs them (a function over the
// globals they read) against a small fake document.

type Fake = {
  appended: { type: string; src: string }[];
  timers: { fn: () => void; ms: number }[];
  listeners: Map<string, () => void>;
  /** delivers a paint entry to the loader's observer */
  paint: (name: string) => void;
};

function runLoader(
  visibility: 'visible' | 'hidden',
  src: string | null,
  entryTypes: string[] = ['paint', 'largest-contentful-paint'],
): Fake {
  let observer: ((list: { getEntriesByName: (n: string) => unknown[] }) => void) | null = null;
  const fake: Fake = {
    appended: [],
    timers: [],
    listeners: new Map(),
    paint: (name) => observer?.({ getEntriesByName: (n) => (n === name ? [{}] : []) }),
  };
  const document = {
    visibilityState: visibility,
    currentScript: { getAttribute: (name: string) => (name === 'data-src' ? src : null) },
    createElement: () => ({ type: '', src: '' }),
    head: { appendChild: (el: { type: string; src: string }) => fake.appended.push(el) },
    addEventListener: (name: string, fn: () => void) => fake.listeners.set(`document:${name}`, fn),
  };
  class PerformanceObserver {
    static supportedEntryTypes = entryTypes;
    constructor(fn: typeof observer) {
      observer = fn;
    }
    observe(): void {}
    disconnect(): void {
      observer = null;
    }
  }
  new Function(
    'document',
    'setTimeout',
    'requestAnimationFrame',
    'PerformanceObserver',
    'addEventListener',
    SITE_SCRIPT_LOADER,
  )(
    document,
    (fn: () => void, ms = 0) => fake.timers.push({ fn, ms }),
    () => {
      throw new Error('the loader waits for the paint entry, not a frame');
    },
    PerformanceObserver,
    (name: string, fn: () => void) => fake.listeners.set(`window:${name}`, fn),
  );
  return fake;
}

describe('SITE_SCRIPT_LOADER', () => {
  it('fetches nothing before the first contentful paint, then the module after it', () => {
    const fake = runLoader('visible', '/_site/site-entry.abc.js');
    fake.paint('first-paint');
    fake.timers.splice(0).forEach((t) => t.fn());
    expect(fake.appended).toEqual([]);
    fake.paint('first-contentful-paint');
    expect(fake.appended).toEqual([]);
    fake.timers.splice(0).forEach((t) => t.fn());
    expect(fake.appended).toEqual([{ type: 'module', src: '/_site/site-entry.abc.js' }]);
  });

  it('takes the load event as a late backstop where paint entries are reported', () => {
    const fake = runLoader('visible', '/_site/site-entry.abc.js');
    fake.listeners.get('window:load')?.();
    expect(fake.timers.map((t) => t.ms)).toEqual([3000]);
    expect(fake.appended).toEqual([]);
    fake.paint('first-contentful-paint');
    fake.timers.splice(0).forEach((t) => t.fn());
    expect(fake.appended).toHaveLength(1);
  });

  it('loads after the load event where paint entries are not reported, and loads once', () => {
    const fake = runLoader('visible', '/_site/site-entry.abc.js', ['navigation']);
    fake.listeners.get('window:load')?.();
    expect(fake.timers.map((t) => t.ms)).toEqual([0]);
    fake.timers.splice(0).forEach((t) => t.fn());
    fake.listeners.get('document:visibilitychange')?.();
    expect(fake.appended).toHaveLength(1);
  });

  it('loads at once in a hidden tab', () => {
    const fake = runLoader('hidden', '/_site/site-entry.abc.js');
    expect(fake.appended).toHaveLength(1);
  });

  it('does nothing without an address', () => {
    const fake = runLoader('visible', null);
    fake.listeners.get('window:load')?.();
    expect(fake.appended).toHaveLength(0);
    expect(fake.listeners.size).toBe(0);
  });
});

describe('HERO_POSTER_EAGER', () => {
  it('makes the drawn appearance’s poster eager and leaves the other lazy', () => {
    for (const theme of ['light', 'dark', null] as const) {
      const images = {
        light: { loading: 'lazy' },
        dark: { loading: 'lazy' },
      };
      const document = {
        documentElement: { getAttribute: () => theme },
        querySelectorAll: (selector: string) =>
          selector.endsWith('.is-dark img') ? [images.dark] : [images.light],
      };
      new Function('document', HERO_POSTER_EAGER)(document);
      const drawn = theme === 'dark' ? 'dark' : 'light';
      const other = drawn === 'dark' ? 'light' : 'dark';
      expect(images[drawn].loading).toBe('eager');
      expect(images[other].loading).toBe('lazy');
    }
  });
});
