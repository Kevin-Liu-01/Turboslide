import type { MutableRefObject } from 'react';
import { useRef } from 'react';

import { useMountEffect } from '../useMountEffect';
import { HERO } from './copy';
import type { OnPress } from './frame-boxes';
import { attachHero, placeOf } from './hero-covers';
import { HeroBox } from './HeroBox';
import { roomAttributes } from './rooms';
import { HERO_COVERS } from './theme-shots';
import { THEME_PICTURES } from './theme-pictures';

/**
 * The hero's row of covers: the live editor in the middle (HeroBox.tsx) and the presentation it
 * holds in the other themes beside it. The two beside it are drawn with the page; the others
 * name their picture in `data-src` until the row turns toward them (hero-covers.ts). The middle
 * cover is the deck's own theme, clear over the editor from the first paint.
 */
export function HeroCovers({ press }: { press?: MutableRefObject<OnPress | null> }) {
  const rail = useRef<HTMLDivElement>(null);
  useMountEffect(() => {
    if (rail.current === null) return undefined;
    const hero = attachHero(rail.current);
    if (press !== undefined) press.current = hero.press;
    return () => {
      if (press !== undefined) press.current = null;
      hero.detach();
    };
  });
  return (
    <div
      ref={rail}
      className="site-covers"
      data-hero-covers=""
      role="group"
      aria-label={HERO.covers.name}
    >
      {HERO_COVERS.map((shot, i) => {
        const at = placeOf(i, 0);
        const src = THEME_PICTURES[shot.id]?.slide;
        return (
          <button
            key={shot.id}
            type="button"
            className="site-cover"
            data-theme={shot.id}
            data-at={at}
            {...(at === 0 ? { 'data-landed': '' } : {})}
            data-control={`site.hero.cover.${shot.id}`}
            aria-label={HERO.covers.cover(shot.name)}
            aria-pressed={at === 0}
            tabIndex={Math.abs(at) === 1 ? 0 : -1}
            {...roomAttributes(shot.room)}
          >
            <img
              {...(Math.abs(at) === 1 ? { src } : { 'data-src': src })}
              width={1600}
              height={900}
              alt=""
              decoding="async"
              fetchPriority="low"
            />
          </button>
        );
      })}
      <HeroBox />
    </div>
  );
}
