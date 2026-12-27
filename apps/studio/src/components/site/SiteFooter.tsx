import { useRef } from 'react';

import { TurboslideMark } from '@turboslide/chrome/TurboslideMark';
import type { Theme } from '@turboslide/viewer/theme';

import { useMountEffect } from '../useMountEffect';
import { attachAppearance } from './appearance';
import { BUILD_COMMIT } from './build';
import { FOOTER } from './copy';
import { SiteLink } from './SiteLink';

const THEMES: readonly Theme[] = ['light', 'dark'];

/**
 * The appearance switch: Light and Dark as the kit's switcher, which `attachAppearance`
 * (appearance.ts) keeps pressed and answers. The server's `aria-pressed` names dark, the boot
 * script's default; the pressed look is drawn from `html[data-theme]` (site.css) before any script.
 */
function AppearanceSwitch() {
  const group = useRef<HTMLDivElement>(null);
  useMountEffect(() => (group.current === null ? undefined : attachAppearance(group.current)));
  return (
    <div
      ref={group}
      className="pt-seg site-appear"
      role="group"
      aria-label={FOOTER.appearance.name}
    >
      {THEMES.map((value) => (
        <button
          key={value}
          type="button"
          className="pt-ib site-appear-opt"
          data-value={value}
          data-control={`site.foot.appearance.${value}`}
          aria-pressed={value === 'dark'}
        >
          {FOOTER.appearance[value]}
        </button>
      ))}
    </div>
  );
}

/**
 * The footer of every site page and the docs, on the room: the mark with the name, four columns
 * of links whose headings (Product, Agents, Docs, Project) assistive technology reads and the page
 * does not draw, then the maker, the build's commit and the appearance switch. On /home the mark
 * goes back to the top (`top`); everywhere else it goes to /home.
 */
export function SiteFooter({ top = false }: { top?: boolean }) {
  return (
    <footer className="site-foot">
      <div className="site-wrap">
        <div className="site-foot-top">
          <SiteLink
            href={top ? '#top' : '/home'}
            control="site.foot.lockup"
            className="site-foot-lockup"
            aria-label={top ? FOOTER.top : FOOTER.home}
          >
            <TurboslideMark size={64} aria-hidden="true" />
          </SiteLink>
          <nav className="site-foot-cols" aria-label={FOOTER.nav}>
            {FOOTER.columns.map((column) => (
              <div key={column.id}>
                <h2 className="site-sr">{column.title}</h2>
                <ul>
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <SiteLink
                        href={link.href}
                        external={link.external}
                        control={`site.foot.${column.id}.${link.label.toLowerCase().replace(/\W+/g, '-')}`}
                      >
                        {link.label}
                      </SiteLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="site-foot-base">
          <p className="site-foot-meta">
            <SiteLink href={FOOTER.made.href} external control="site.foot.maker">
              {FOOTER.made.name}
            </SiteLink>
            {BUILD_COMMIT === null ? null : (
              <SiteLink
                href={FOOTER.build.href(BUILD_COMMIT)}
                external
                control="site.foot.build"
                aria-label={FOOTER.build.name(BUILD_COMMIT)}
              >
                {FOOTER.build.label} <code className="site-foot-sha">{BUILD_COMMIT}</code>
              </SiteLink>
            )}
          </p>
          <AppearanceSwitch />
        </div>
      </div>
    </footer>
  );
}
