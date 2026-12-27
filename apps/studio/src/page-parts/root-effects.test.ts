// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { EditorSkeleton } from '../components/EditorSkeleton';
import { RootEffects } from './root-effects';

// What the page a share link opens in takes from the first script's drawing (link-boot.ts).

const at = vi.hoisted(() => ({ path: '/' }));
vi.mock('./navigation', () => ({ usePath: () => at.path }));

const hueAfter = (path: string): string => {
  at.path = path;
  const root = document.documentElement;
  root.style.setProperty('--ts-room-slide-h', '48');
  const app = createRoot(document.createElement('div'));
  act(() => app.render(createElement(RootEffects)));
  const hue = root.style.getPropertyValue('--ts-room-slide-h');
  act(() => app.unmount());
  return hue;
};

describe("a share link's page", () => {
  it('stays in the room of the slide its first script drew', () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    expect(hueAfter('/open')).toBe('48');
    expect(hueAfter('/docs')).toBe('264');
  });

  it('is marked, so its skeleton keeps no column for the inspector', () => {
    const drawn = renderToStaticMarkup(EditorSkeleton({ stage: 'slide' }));
    expect(drawn).toContain('data-link=""');
    expect(renderToStaticMarkup(EditorSkeleton())).not.toContain('data-link');
  });
});
