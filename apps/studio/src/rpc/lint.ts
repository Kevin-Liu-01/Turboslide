import type { Finding } from '@turboslide/schema/findings';

import type * as S from '../server/lint';
import type { LintSlidesInput } from '../server/lint';
import { rpcFn } from './call';

/**
 * The browser side of server/lint.ts (docs/REBUILD.md 4.3 item 1): `lintSlides`, moved here with
 * its body unchanged, over the stub that calls `/api/s/lint.lintSlides`.
 */

const lintSlidesFn = rpcFn<typeof S.lintSlidesFn>('lint.lintSlides', 'POST');

/** lint.run over the store's document; JSON text on the wire (see write.ts on why). */
export async function lintSlides(input: LintSlidesInput): Promise<Finding[]> {
  return JSON.parse(await lintSlidesFn({ data: JSON.stringify(input) })) as Finding[];
}
