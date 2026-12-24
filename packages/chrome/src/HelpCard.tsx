import { useLayoutEffect, useRef, useState } from 'react';

import { MOTION } from '@turboslide/theme/scale';
import { motionReduced } from '@turboslide/viewer/reduce-motion';

import { useLayer } from './Layer';
import { useMountEffect } from './lib/useMountEffect';
import { usePtShell } from './shell-context';
import type { ShellKeys } from './shell-data';
import { shellKeyRows } from './useShellKeys';
import type { ShellKeyGroup, ShellKeyRow } from './useShellKeys';

import './HelpCard.css';

/**
 * The keyboard card of the routes that are not the editor, opened with ?. Its rows come from the one
 * key table in useShellKeys (shellKeyRows), so the card is always true for the route that shows it.
 * A click anywhere closes it; Escape is handled by the key owner. On close the card stays mounted
 * for the out duration with .is-closing so it can leave.
 */
export type HelpCardProps = {
  /** replaces the rows derived from the shell */
  rows?: readonly ShellKeyRow[];
  /** replaces the footnote derived from the shell; an empty string hides it */
  note?: string;
};

const GROUPS: readonly ShellKeyGroup[] = ['Move', 'View', 'Panels', 'Theme'];

/** How long the card stays for its exit: the out duration (--pt-dur-out). */
const OUT_MS = MOTION.outMs;

/** The footnote for a route. */
export function helpNote(keys: ShellKeys): string {
  return keys === 'paged'
    ? 'Click the left or right half of the sheet to move, or swipe on touch. In the book view, click a page to open it. The URL hash tracks your place.'
    : 'The sheet scrolls in place; the sidebar tracks the section in view. The URL hash tracks your place.';
}

export function HelpCard({ rows, note }: HelpCardProps) {
  const shell = usePtShell();
  const { helpOpen } = shell;
  /* true from the close until the exit has run, so the card is still there to fade */
  const [closing, setClosing] = useState(false);
  const wasOpen = useRef(false);
  const timer = useRef(0);
  /* in the browser's top layer while it is open or leaving */
  const scrim = useRef<HTMLDivElement>(null);
  useLayer(scrim, { layer: 'dialog', open: helpOpen || closing });

  useLayoutEffect(() => {
    window.clearTimeout(timer.current);
    if (helpOpen) {
      wasOpen.current = true;
      setClosing(false);
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    if (motionReduced()) return;
    setClosing(true);
    timer.current = window.setTimeout(() => setClosing(false), OUT_MS);
  }, [helpOpen]);

  useMountEffect(() => () => window.clearTimeout(timer.current));

  if (!helpOpen && !closing) return null;
  const list = rows ?? shellKeyRows(shell);
  const foot = note ?? helpNote(shell.keys);
  const groups = GROUPS.map((group) => ({
    group,
    rows: list.filter((row) => row.group === group),
  })).filter((entry) => entry.rows.length > 0);
  return (
    <div
      ref={scrim}
      className={helpOpen ? 'pt-help' : 'pt-help is-closing'}
      aria-hidden={!helpOpen}
      onClick={() => shell.setHelp(false)}
    >
      <div
        className="pt-help-card pt-window pt-scroll"
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
      >
        <h3>Keyboard shortcuts</h3>
        <table>
          {groups.map((entry) => (
            <tbody key={entry.group}>
              <tr className="pt-help-group">
                <th colSpan={2}>{entry.group}</th>
              </tr>
              {entry.rows.map((row) => (
                <tr key={row.keys}>
                  <td>{row.action}</td>
                  <td className="pt-help-keys">{row.keys}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        {foot ? <p>{foot}</p> : null}
      </div>
    </div>
  );
}
