import { openShareLink } from '../../../server/link-exchange';
import { route } from '../../../server/next/route';

export const maxDuration = 300;

/** The opening page's exchange of a share link's token (server/link-exchange.ts). */
export const POST = route((request) => openShareLink(request));
