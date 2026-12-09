import { useEffect, useEffectEvent, useState } from 'react';

import type { Version } from '@turboslide/schema/mutations';

import type { VersionDiffView } from './editor-shell';

/**
 * The diff Show changes draws for the picked version (SPEC-3 5.7). While Show changes is on, each
 * pick asks once for its diff; a later pick, a cleared pick or Show changes off ends that request,
 * and its answer or its error is dropped. The diff is returned only for the version it was asked
 * for, so a new pick shows no marks until its own answer lands.
 *
 * Before this hook the shell drew whichever answer landed last. Turning Show changes on over a
 * remembered pick asks again for that version's diff, and on the blob tier that answer (two older
 * documents rebuilt) landed after the newest pick's and replaced its marks: the deploy guard's
 * preview walk of 721e93713, core matrix row `versions.show-changes-marks`.
 */
export function useVersionDiff(
  showChanges: boolean,
  picked: Version | null,
  ask: (version: Version) => Promise<VersionDiffView>,
  onError: (error: unknown) => void,
): VersionDiffView | null {
  const [answer, setAnswer] = useState<{ n: number; diff: VersionDiffView } | null>(null);
  const askFor = useEffectEvent(ask);
  const fail = useEffectEvent(onError);
  useEffect(() => {
    if (!showChanges || picked === null) return;
    let wanted = true;
    /* a synchronous throw from `ask` becomes a refusal, said like any other */
    new Promise<VersionDiffView>((resolve) => resolve(askFor(picked))).then(
      (diff) => {
        if (wanted) setAnswer({ n: picked.n, diff });
      },
      (error: unknown) => {
        if (wanted) fail(error);
      },
    );
    return () => {
      wanted = false;
    };
  }, [showChanges, picked]);
  return showChanges && picked !== null && answer?.n === picked.n ? answer.diff : null;
}
