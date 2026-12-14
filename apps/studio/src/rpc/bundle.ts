import type * as S from '../server/bundle';
import type { ConnectFacts } from '../server/bundle';
import { rpcFn } from './call';

/**
 * The browser side of server/bundle.ts (docs/REBUILD.md 4.3 item 1): the deck transfer's ticket
 * and Connect card wrappers, moved here with their bodies unchanged, over stubs that call the
 * server functions at `/api/s/bundle.<name>`.
 */

const bundleDownloadTicketFn = rpcFn<typeof S.bundleDownloadTicketFn>(
  'bundle.bundleDownloadTicket',
  'POST',
);
const bundleUploadTicketFn = rpcFn<typeof S.bundleUploadTicketFn>(
  'bundle.bundleUploadTicket',
  'POST',
);
const connectFactsFn = rpcFn<typeof S.connectFactsFn>('bundle.connectFacts', 'GET');

/** Download deck bundle (the /decks row, the Export menu): the route URL with a ticket, no bearer needed. */
export async function bundleDownloadTicket(input: { deckId: string }): Promise<{ url: string }> {
  return bundleDownloadTicketFn({ data: input });
}

/** Upload deck bundle (the /decks form): the route URL with a ticket; the page posts the zip to it. */
export async function bundleUploadTicket(): Promise<{ url: string; maxBytes: number }> {
  return bundleUploadTicketFn();
}

/** What the Connect card on /decks shows. */
export async function connectFacts(): Promise<ConnectFacts> {
  return connectFactsFn();
}
