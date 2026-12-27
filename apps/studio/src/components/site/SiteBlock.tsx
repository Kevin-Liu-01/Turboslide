import type { ReactNode } from 'react';

import type { Room } from '@turboslide/chrome/room';

import { Keyed } from './Keyed';
import { roomAttributes } from './rooms';

/**
 * A block of /features and /about: its heading as the h2 with its key words in the room's colour
 * (Keyed.tsx), then `children`. With a `room` the page takes that room as the block reaches the
 * middle of the window (rooms.ts).
 */
export function SiteBlock({
  id,
  heading,
  keys = [],
  room,
  children,
}: {
  id: string;
  heading: string;
  keys?: readonly string[];
  room?: Room;
  children: ReactNode;
}) {
  const title = `site-block-${id}`;
  return (
    <section
      className="site-block site-wrap"
      id={id}
      aria-labelledby={title}
      {...(room === undefined ? {} : roomAttributes(room))}
    >
      <h2 id={title} className="t-title">
        <Keyed text={heading} keys={keys} />
      </h2>
      <div className="site-block-body">{children}</div>
    </section>
  );
}
