import { useRef } from 'react';

import { AVATAR_PRESS, HERO } from './copy';
import type { OnPress } from './frame-boxes';
import { HeroBox } from './HeroBox';
import { roomAttributes } from './rooms';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';
import { SECTION_ROOMS } from './theme-shots';
import { Title } from './Title';

/** The ring's eight handles, from its top left corner clockwise. */
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

/**
 * The first screen: the h1 as a text object someone has selected on a slide, with the editor's
 * ring and handles round it, the lead beside the two buttons, then the live editor across the
 * window, which starts above the fold. The page stands in the room of the deck in that editor.
 * The box holds a picture of the editor until the live one is ready (HeroBox.tsx) and never
 * changes size. A press on an avatar of the title goes to the live editor (`press`).
 */
export function Hero() {
  const press = useRef<OnPress | null>(null);
  return (
    <section
      className="site-hero"
      aria-labelledby="site-title"
      {...roomAttributes(SECTION_ROOMS.northwind)}
    >
      <div className="site-hero-copy site-wrap">
        <div className="site-sel">
          <i className="site-sel-ring" aria-hidden="true">
            {HANDLES.map((at) => (
              <i key={at} className="site-sel-h" data-at={at} />
            ))}
          </i>
          <Title onPress={(who) => press.current?.(who)} />
        </div>
        {/* what pressing an avatar does, read after its name (AvatarStack.tsx) */}
        <span id={AVATAR_PRESS.person.id} hidden>
          {AVATAR_PRESS.person.sentence}
        </span>
        <span id={AVATAR_PRESS.agent.id} hidden>
          {AVATAR_PRESS.agent.sentence}
        </span>
        <div className="site-hero-row">
          <p className="t-lead">{HERO.lead}</p>
          <div className="site-btns">
            <SiteLink
              href={HERO.primary.href}
              control={HERO.primary.id}
              className="pt-ib is-solid site-btn"
            >
              <SiteIcon name="plus" />
              {HERO.primary.label}
            </SiteLink>
            <SiteLink
              href={HERO.secondary.href}
              control={HERO.secondary.id}
              className="pt-ib is-soft site-btn"
            >
              {HERO.secondary.label}
            </SiteLink>
          </div>
        </div>
      </div>
      <figure className="site-fig site-wrap">
        <HeroBox press={press} />
      </figure>
    </section>
  );
}
