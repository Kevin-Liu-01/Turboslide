import { useRef } from 'react';

import { AVATAR_PRESS, HERO } from './copy';
import type { OnPress } from './frame-boxes';
import { HeroCovers } from './HeroCovers';
import { roomAttributes } from './rooms';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';
import { SECTION_ROOMS } from './theme-shots';
import { Title } from './Title';

/**
 * The first screen, composed as the deck list's Covers (docs/redesign/WASH.md 6): the h1, the lead
 * and the two buttons in the middle as one group with air around it, then the live editor as the
 * one large cover, with the same presentation in other themes at both edges (HeroCovers.tsx). The
 * page stands in the room of the deck in that editor and changes with it. A press on an avatar of
 * the title goes to the live editor (`press`).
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
        <Title onPress={(who) => press.current?.(who)} />
        {/* what pressing an avatar does, read after its name (AvatarStack.tsx) */}
        <span id={AVATAR_PRESS.person.id} hidden>
          {AVATAR_PRESS.person.sentence}
        </span>
        <span id={AVATAR_PRESS.agent.id} hidden>
          {AVATAR_PRESS.agent.sentence}
        </span>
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
      <figure className="site-fig">
        <HeroCovers press={press} />
      </figure>
    </section>
  );
}
