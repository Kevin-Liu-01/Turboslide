import { CodePanel } from './CodePanel';
import type { Shot } from './pages-copy';
import { ProductCrop } from './ProductCrop';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';

/**
 * A part of the product on /features or beside the answers of /faq: a capture of it, or its
 * commands, over the link to the block or the answer it belongs to.
 */
export function ShotFigure({
  shot,
  control,
  priority = false,
}: {
  shot: Shot;
  /** the prefix of the link's `data-control` id */
  control: string;
  /** the capture is on the page's first screen */
  priority?: boolean;
}) {
  return (
    <>
      {shot.kind === 'crop' ? (
        <ProductCrop name={shot.name} alt={shot.alt} priority={priority} />
      ) : (
        <CodePanel lines={shot.lines} />
      )}
      <SiteLink href={shot.href} control={`${control}.${shot.id}`} className="pt-ib site-shot-link">
        <SiteIcon name={shot.icon} />
        {shot.label}
      </SiteLink>
    </>
  );
}
