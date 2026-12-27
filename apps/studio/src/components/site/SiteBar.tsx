import type { ReactNode } from 'react';
import { useRef } from 'react';

import { ThemeButton } from '@turboslide/chrome/ThemeButton';
import { TurboslideMark } from '@turboslide/chrome/TurboslideMark';

import { useMountEffect } from '../useMountEffect';
import { NAV } from './copy';
import { attachSignInSlot } from './sign-in-slot';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';

/**
 * The band of the site pages and /docs, as the editor has it: the mark and the name, a few quiet
 * links, and New Presentation as the one filled control, on the room itself. It stays at the top
 * of the window, and what scrolls passes under it.
 *
 * About, FAQ and GitHub leave under 1024 px and the other links at 720 px, where the footer
 * carries them (site.css). Sign In appears once the deployment answers that it offers a method
 * (sign-in-slot.ts); its slot has its width from the first paint, so nothing moves. The skip link
 * comes first in the Tab order and shows on focus.
 *
 * The docs' band (`docs`) holds `slot` (Documentation and the search) in place of the links and
 * draws no Sign In.
 */
export function SiteBar({
  slot,
  skipTo = '#main',
  docs = false,
}: {
  slot?: ReactNode;
  skipTo?: string;
  docs?: boolean;
}) {
  const signIn = useRef<HTMLSpanElement>(null);
  useMountEffect(() => (signIn.current === null ? undefined : attachSignInSlot(signIn.current)));
  return (
    <header className="site-bar">
      <a className="pt-ib is-solid site-skip" href={skipTo}>
        {NAV.skip}
      </a>
      <div className="site-wrap site-bar-row">
        <SiteLink
          href="/home"
          control="site.nav.lockup"
          className="site-lockup"
          aria-label={NAV.lockup.name}
        >
          <TurboslideMark size={28} aria-hidden="true" />
          <span>{NAV.lockup.word}</span>
        </SiteLink>
        {slot}
        {docs ? null : (
          <nav className="site-bar-nav" aria-label="Site">
            {NAV.links.map((link) => (
              <SiteLink
                key={link.id}
                href={link.href}
                external={link.external}
                control={link.id}
                className={link.wide ? 'pt-ib site-bar-link is-wide' : 'pt-ib site-bar-link'}
              >
                {link.label}
              </SiteLink>
            ))}
          </nav>
        )}
        <div className="site-bar-act">
          <ThemeButton className="site-bar-theme" />
          {docs ? null : <span ref={signIn} className="site-bar-signin" />}
          <SiteLink
            href={NAV.newPresentation.href}
            control={docs ? 'docs.bar.new' : 'site.nav.new'}
            className="pt-ib is-solid site-btn site-bar-new"
          >
            <SiteIcon name="plus" />
            {NAV.newPresentation.label}
          </SiteLink>
        </div>
      </div>
    </header>
  );
}
