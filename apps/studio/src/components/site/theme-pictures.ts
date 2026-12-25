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

/**
 * The Northwind title slide in each theme, the product's own render: 1600 by 900 for the hero's
 * covers and the themes' stage, 320 by 180 for the dock.
 */
export const THEME_PICTURES: Readonly<Record<string, { slide: string; small: string }>> = {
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
