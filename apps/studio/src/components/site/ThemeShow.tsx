import { useRef } from 'react';

import { useMountEffect } from '../useMountEffect';
import { STORY } from './copy';
import mintSmall from './pictures/theme-mint-small.webp';
import mint from './pictures/theme-mint.webp';
import coralSmall from './pictures/theme-coral-small.webp';
import coral from './pictures/theme-coral.webp';
import nightSmall from './pictures/theme-night-small.webp';
import night from './pictures/theme-night.webp';
import signalSmall from './pictures/theme-signal-small.webp';
import signal from './pictures/theme-signal.webp';
import slateSmall from './pictures/theme-slate-small.webp';
import slate from './pictures/theme-slate.webp';
import swissSmall from './pictures/theme-swiss-small.webp';
import swiss from './pictures/theme-swiss.webp';
import sandSmall from './pictures/theme-sand-small.webp';
import sand from './pictures/theme-sand.webp';
import simpleSmall from './pictures/theme-simple-small.webp';
import simple from './pictures/theme-simple.webp';
import generalTranslationSmall from './pictures/theme-general-translation-small.webp';
import generalTranslation from './pictures/theme-general-translation.webp';
import { roomAttributes } from './rooms';
import { attachThemeShow } from './theme-show';
import { THEME_SHOTS } from './theme-shots';

/** Each theme's title slide at the size of the stage and at the size of the dock. */
const PICTURES: Readonly<Record<string, { slide: string; small: string }>> = {
  mint: { slide: mint.src, small: mintSmall.src },
  coral: { slide: coral.src, small: coralSmall.src },
  night: { slide: night.src, small: nightSmall.src },
  signal: { slide: signal.src, small: signalSmall.src },
  slate: { slide: slate.src, small: slateSmall.src },
  swiss: { slide: swiss.src, small: swissSmall.src },
  sand: { slide: sand.src, small: sandSmall.src },
  simple: { slide: simple.src, small: simpleSmall.src },
  'general-translation': { slide: generalTranslation.src, small: generalTranslationSmall.src },
};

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
              src={PICTURES[shot.id]?.slide}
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
                  src={PICTURES[shot.id]?.small}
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
