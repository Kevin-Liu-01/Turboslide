import Link from 'next/link';
import type { ReactNode } from 'react';

import { AppBarBrand } from '@turboslide/chrome/AppBarBrand';
/* the base glyphs alone, without the editor's set (hardening HR-PC#2) */
import { Icon } from '@turboslide/chrome/icons-base';
import { HOME } from '@turboslide/chrome/menus/page-words';
import { tipProps } from '@turboslide/chrome/Tooltip';

import { RouterLinkSlot } from './link-slot';

/** The places of the deck list, in the band's order. */
export type DecksPlace = 'decks' | 'templates' | 'trash';

/** A place's control: the way back carries the page's own name, as each page always named it. */
const controlOf = (to: DecksPlace, from: DecksPlace): string =>
  to === 'decks'
    ? from === 'decks'
      ? 'home.decks'
      : `${from}.back`
    : to === 'templates'
      ? 'home.gallery'
      : 'home.trash';

const PLACES = [
  { place: 'decks', href: '/decks', label: 'Presentations', doc: 'Every presentation you have.' },
  {
    place: 'templates',
    href: '/decks/templates',
    label: 'Templates',
    doc: 'Every template you can start from, including the ones saved here.',
  },
  {
    place: 'trash',
    href: '/decks/trash',
    label: HOME.trash,
    doc: 'Opens the presentations moved to the trash.',
  },
] as const;

/**
 * The band across the deck list, the templates and the trash: the lockup, the places, the page's
 * own middle (the search) and its end (Sign In and New Presentation). It is the same band on every
 * one of them, so moving between them changes only what stands under it.
 */
export function DecksBand({
  place,
  children,
  end,
}: {
  place: DecksPlace;
  /** the middle: the search field */
  children?: ReactNode;
  /** before New Presentation */
  end?: ReactNode;
}) {
  return (
    <header className="ts-appbar ts-decks-band">
      <div className="ts-decks-band-start">
        <AppBarBrand linkComponent={RouterLinkSlot} homeTo="/decks" aboutTo="/home" />
        <nav className="ts-decks-places" aria-label="Presentations">
          {PLACES.map((each) => (
            <Link
              key={each.place}
              href={each.href}
              className={place === each.place ? 'pt-ib is-on' : 'pt-ib'}
              aria-current={place === each.place ? 'page' : undefined}
              data-control={controlOf(each.place, place)}
              {...tipProps({ name: each.label, doc: each.doc })}
            >
              {each.label}
            </Link>
          ))}
        </nav>
      </div>
      {children}
      <div className="ts-decks-band-end">
        {end}
        <Link
          href="/new"
          className="pt-ib is-solid ts-decks-new"
          data-control="home.blank"
          aria-label={HOME.blank}
          {...tipProps({ name: HOME.blank, doc: 'Starts an untitled presentation.' })}
        >
          <Icon name="plus" />
          <span className="pt-lb">New Presentation</span>
        </Link>
      </div>
    </header>
  );
}
