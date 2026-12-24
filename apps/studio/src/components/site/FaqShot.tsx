import { CodePanel } from './CodePanel';
import type { Shot } from './pages-copy';
import { ProductCrop } from './ProductCrop';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';

/**
 * The part of the product an answer of /faq is about: a capture of it, or its commands, over the
 * link that opens the answer.
 */
export function FaqShot({ shot }: { shot: Shot }) {
  return (
    <>
      {shot.kind === 'crop' ? (
        <ProductCrop name={shot.name} alt={shot.alt} />
      ) : (
        <CodePanel lines={shot.lines} />
      )}
      <SiteLink
        href={shot.href}
        control={`site.faq.shot.${shot.id}`}
        className="pt-ib site-shot-link"
      >
        <SiteIcon name={shot.icon} />
        {shot.label}
      </SiteLink>
    </>
  );
}
