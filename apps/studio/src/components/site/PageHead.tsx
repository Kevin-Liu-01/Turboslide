import type { ReactNode } from 'react';

import { Keyed } from './Keyed';
import type { PageHeadCopy } from './pages-copy';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';

/**
 * The head of /features, /faq and /about, drawn as /home draws its first screen: the h1 with its
 * key words in the room's colour (Keyed.tsx), then the lead, where the page has one, and the
 * page's two buttons, then `children`.
 */
export function PageHead({ copy, children }: { copy: PageHeadCopy; children?: ReactNode }) {
  return (
    <header className="site-page-head">
      <h1 className="t-display">
        <Keyed text={copy.title} keys={copy.keys} />
      </h1>
      <div className="site-page-row">
        {copy.lead === undefined ? null : <p className="t-lead">{copy.lead}</p>}
        <div className="site-btns">
          {copy.actions.map((action, i) => (
            <SiteLink
              key={action.id}
              href={action.href}
              external={action.external ?? false}
              control={action.id}
              className={`pt-ib ${i === 0 ? 'is-solid' : 'is-soft'} site-btn`}
            >
              <SiteIcon name={action.icon} />
              {action.label}
            </SiteLink>
          ))}
        </div>
      </div>
      {children}
    </header>
  );
}
