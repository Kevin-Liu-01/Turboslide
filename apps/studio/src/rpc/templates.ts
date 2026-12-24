import type { CreateDeckResult, TemplateWriteResult } from '@turboslide/store/templates';

import type * as S from '../server/templates';
import type { CreateFromTemplateInput, TemplateGallery } from '../server/templates';
import { rpcFn } from './call';
import { DRAFT_BASE_ADDRESS } from './write';

/**
 * The browser side of server/templates.ts (docs/REBUILD.md 4.3 item 1): the gallery's and the
 * /decks strip's wrappers, moved here with their bodies unchanged, over stubs that call the server
 * functions at `/api/s/templates.<name>`. A page's server component calls the server function of
 * server/templates.ts directly instead.
 */

const listTemplateGalleryFn = rpcFn<typeof S.listTemplateGalleryFn>(
  'templates.listTemplateGallery',
  'GET',
);
const createFromTemplateFn = rpcFn<typeof S.createFromTemplateFn>(
  'templates.createFromTemplate',
  'POST',
);
const renameTemplateFn = rpcFn<typeof S.renameTemplateFn>('templates.renameTemplate', 'POST');
const deleteTemplateFn = rpcFn<typeof S.deleteTemplateFn>('templates.deleteTemplate', 'POST');
const setDefaultTemplateFn = rpcFn<typeof S.setDefaultTemplateFn>(
  'templates.setDefaultTemplate',
  'POST',
);

/** The gallery's rows with their covers (the /decks/templates loader and the /decks strip). */
export async function listTemplateGallery(): Promise<TemplateGallery> {
  return listTemplateGalleryFn();
}

/** A new deck from any template of the index (the gallery's cards, the /decks strip). */
export async function createFromTemplate(
  input: CreateFromTemplateInput,
): Promise<CreateDeckResult> {
  return createFromTemplateFn({ data: input });
}

/** Rename on the gallery card's menu (`template.rename`): the id and the folder stay. */
export async function renameStoredTemplate(input: {
  id: string;
  name: string;
}): Promise<TemplateWriteResult> {
  return renameTemplateFn({ data: input });
}

/** Delete on the gallery card's menu (`template.delete`), after the page's confirm; the default is refused. */
export async function deleteStoredTemplate(input: {
  id: string;
}): Promise<{ id: string; removed: true }> {
  const done = await deleteTemplateFn({ data: input });
  await refreshDraftBase();
  return done;
}

/** This browser keeps what /new opens for ten seconds; a new default replaces its copy at once. */
async function refreshDraftBase(): Promise<void> {
  await fetch(DRAFT_BASE_ADDRESS, {
    cache: 'reload',
    headers: { accept: 'application/json' },
    credentials: 'same-origin',
  }).catch(() => undefined);
}

/**
 * Use for new presentations (`template.setDefault`): /new and the Blank card start from this
 * template from now on, and every Reset and default logo read its kit; `blank` restores the
 * blank deck.
 */
export async function useTemplateForNew(input: {
  id: string;
}): Promise<{ default: string; name: string }> {
  const done = await setDefaultTemplateFn({ data: input });
  await refreshDraftBase();
  return done;
}
