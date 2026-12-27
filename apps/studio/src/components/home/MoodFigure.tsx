import { MOOD_PICTURES } from '@turboslide/theme/brand/site';
import type { MoodPicture } from '@turboslide/theme/brand/site';

import './mood.css';

/**
 * A mood picture drawn into the room of a page outside the editor: the picture's two tone twin at
 * its own pixels, blended into the ground so only its dots show, and its name and credit in the
 * corner, as `packages/theme/brand/site.ts` `MOOD_PICTURES` carries them.
 * The stored appearance's twin alone is requested. The figure fills its host, which places it.
 */
export function MoodFigure({
  picture = MOOD_PICTURES.earth,
  control,
}: {
  picture?: MoodPicture;
  control?: string;
}) {
  return (
    <figure className="ts-mood" data-control={control} data-mood={picture.from}>
      {(['light', 'dark'] as const).map((theme) => (
        <img
          key={theme}
          className={`ts-mood-img ts-mood-only-${theme}`}
          src={picture[theme]}
          width={1600}
          height={900}
          alt={picture.alt}
          loading="lazy"
          decoding="async"
          data-theme-twin={theme}
        />
      ))}
      <figcaption className="ts-mood-credit">
        {picture.title}. {picture.credit}
      </figcaption>
    </figure>
  );
}
