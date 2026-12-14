import type * as S from '../server/render';
import type { RenderSlidesInput, RenderSlidesResult } from '../server/render';
import { rpcFn } from './call';

/**
 * The browser side of server/render.ts (docs/REBUILD.md 4.3 item 1): `renderSlideImages`, moved
 * here with its body unchanged, over the stub that calls `/api/s/render.renderSlideImages`. A
 * route handler on the server calls `renderSlideImagesFn` of server/render.ts instead.
 */

const renderSlideImagesFn = rpcFn<typeof S.renderSlideImagesFn>('render.renderSlideImages', 'POST');

/** render.slide through the worker; JSON text on the wire (see write.ts on why). */
export async function renderSlideImages(input: RenderSlidesInput): Promise<RenderSlidesResult> {
  return JSON.parse(
    await renderSlideImagesFn({ data: JSON.stringify(input) }),
  ) as RenderSlidesResult;
}
