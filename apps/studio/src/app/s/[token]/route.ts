import { followShareLink } from '../../../server/link-exchange';
import { route } from '../../../server/next/route';

export const maxDuration = 300;

/** A share link for every request but a browser's navigation (server/link-exchange.ts). */
export const GET = route<{ token: string }>((request, { token }) =>
  followShareLink(request, token),
);
