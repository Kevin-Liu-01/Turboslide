import { useRef } from 'react';

import { useMountEffect } from '../useMountEffect';
import { STORY } from './copy';
import { roomAttributes } from './rooms';
import { attachThemeShow } from './theme-show';
import { THEME_PICTURES } from './theme-pictures';
import { THEME_SHOTS } from './theme-shots';

/**
 * One slide in the nine themes: the slide large, and under it the nine small ones to choose from.
 * `attachThemeShow` (theme-show.ts) draws the chosen one and hands its room to the page; this
 * component calls it on mount, and on /home's static load the site script does (site-entry.ts).
 * The pictures are the product's own render of the Northwind title slide, 1600 by 900.
 */
export function ThemeShow() {
  const show = useRef<HTMLDivElement>(null);
  useMountEffect(() => (show.current === null ? undefined : attachThemeShow(show.current)));
  const [first] = THEME_SHOTS;
  return (
    <section
      className="site-chapter site-wrap"
      data-chapter="themes"
      aria-labelledby="site-chapter-themes"
      {...(first === undefined ? {} : roomAttributes(first.room))}
    >
      <header className="site-chapter-head">
        <h2 id="site-chapter-themes" className="t-title">
          {STORY.themes.heading}
        </h2>
      </header>
      <div ref={show} className="site-themes">
        <figure className="site-fig site-theme-stage">
          {THEME_SHOTS.map((shot) => (
            <img
              key={shot.id}
              className="site-theme-slide"
              data-theme={shot.id}
              {...(shot === first ? { 'data-shown': 'now' } : {})}
              src={THEME_PICTURES[shot.id]?.slide}
              width={1600}
              height={900}
              alt={STORY.themes.alt(shot.name)}
              loading="lazy"
              decoding="async"
            />
          ))}
        </figure>
        <div className="site-theme-dock" role="group" aria-label={STORY.themes.name}>
          {THEME_SHOTS.map((shot) => (
            <button
              key={shot.id}
              type="button"
              className="pt-tile site-theme"
              data-theme={shot.id}
              data-control={`site.theme.${shot.id}`}
              aria-label={shot.name}
              aria-pressed={shot === first}
              tabIndex={shot === first ? 0 : -1}
              {...roomAttributes(shot.room)}
            >
              <span className="pt-tile-pic">
                <img
                  src={THEME_PICTURES[shot.id]?.small}
                  width={320}
                  height={180}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
