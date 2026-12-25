import type { CSSProperties } from 'react';

import { FIGURE_SIZES } from '../../docs/figures';
import { figureSource } from '../../docs/markdown';

/**
 * A docs figure's two `<picture>` elements, one per appearance (the other never fetched, as
 * ThemePicture draws it), each with the phone cut at 720 px and under where the capture has one.
 * `priority` is for a picture of a page's first screen: both stay lazy, so the hidden appearance
 * is never fetched, and the shown one is fetched at high priority once the browser starts it.
 */
function CropPictures({
  name,
  alt,
  priority = false,
}: {
  name: string;
  alt: string;
  priority?: boolean;
}) {
  const size = FIGURE_SIZES[name];
  if (size === undefined) return null;
  return (
    <>
      {(['light', 'dark'] as const).map((appearance) => (
        <picture key={appearance} className={`site-pic is-${appearance}`}>
          {size.phone === undefined ? null : (
            <source
              media="(max-width: 720px)"
              srcSet={figureSource(name, appearance, true)}
              width={size.phone.width}
              height={size.phone.height}
            />
          )}
          <img
            src={figureSource(name, appearance, false)}
            width={size.width}
            height={size.height}
            alt={alt}
            loading="lazy"
            decoding="async"
            {...(priority ? { fetchPriority: 'high' as const } : {})}
          />
        </picture>
      ))}
    </>
  );
}

/**
 * A capture of the product on a site page: one of the docs' figures (public/docs/figures, written
 * by scripts/site/capture.mjs), at its native width at most.
 */
export function ProductCrop({
  name,
  alt,
  priority = false,
}: {
  name: string;
  alt: string;
  priority?: boolean;
}) {
  const size = FIGURE_SIZES[name];
  if (size === undefined) return null;
  return (
    <figure
      className="site-crop"
      data-figure={name}
      style={{ '--crop-w': `${size.width}px` } as CSSProperties}
    >
      <CropPictures name={name} alt={alt} priority={priority} />
    </figure>
  );
}
