import { HERO } from './copy';
import { ThemePicture } from './ThemePicture';

import heroDarkPhone from './pictures/hero-342-dark.webp';
import heroLightPhone from './pictures/hero-342-light.webp';
import heroDark from './pictures/hero-1040-dark.webp';
import heroLight from './pictures/hero-1040-light.webp';

/**
 * The hero's box (docs/SITE.md A.3, C.11): the poster, a capture of the live editor in each
 * appearance, in a box whose size never changes. `attachHeroBox` (frame-boxes.ts) loads the live
 * editor over it after the page's `load` and swaps it in; the row of covers it stands in attaches
 * it (hero-covers.ts `attachHero`).
 */
export function HeroBox() {
  return (
    <div
      className="site-hero-box"
      data-hero-box=""
      data-state="poster"
      data-frame-title={HERO.figure.frameTitle}
    >
      <ThemePicture
        light={{ wide: heroLight.src, phone: heroLightPhone.src }}
        dark={{ wide: heroDark.src, phone: heroDarkPhone.src }}
        wideSize={[2080, 1040]}
        phoneSize={[684, 1120]}
        alt={HERO.figure.alt}
        priority
      />
    </div>
  );
}
