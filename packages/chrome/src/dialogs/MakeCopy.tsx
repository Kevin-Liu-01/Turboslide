import { useState } from 'react';

import type { Version } from '@turboslide/schema/mutations';

import { Dialog, DialogCheck, DialogField } from '../Dialog';
import { useEditorShell } from '../editor-shell-context';
import { DIALOGS } from '../menus/strings';
import { tipProps } from '../Tooltip';
import { formatWhen } from '../VersionsPanel';

/** The lead that names the version a copy holds, worded as the Version history panel words it. */
function versionLead(version: Version): string {
  const when = formatWhen(version.createdAt);
  return version.note !== '' ? `${version.note}, ${when}` : `The version of ${when}`;
}

/**
 * File > Make a copy (gslides-parity SPEC 2.1, 6.5, 12 "Dialogs"; SPEC-3 5.3): Name prefilled
 * "Copy of <title>" and selected, Remove speaker notes, "Copy comments" under it (unticked,
 * Google's default; `deck.copy { copyComments }`), Make a copy. `selected` copies the filmstrip's
 * selection only. `version` (Version history > a version's More > Make a copy, SPEC-3 5.7)
 * copies the document at that version, `deck.copy { atRevision }`, and the lead names it. One
 * `deck.copy`; the copy opens in a new tab. A copier who may not take the speaker notes out of the
 * deck (no `exportNotes`: a viewer, a commenter) gets a copy without them whatever the box says
 * (the studio's access.ts `copyShapeFor`), so the box shows them removed and cannot be cleared.
 */
export function MakeCopyDialog({
  selected = false,
  version,
}: {
  selected?: boolean;
  version?: Version;
}) {
  const shell = useEditorShell();
  const { input } = shell;
  const title = input.document.deck.title;
  const [name, setName] = useState(`Copy of ${title}`);
  const [removeNotes, setRemoveNotes] = useState(false);
  const [copyComments, setCopyComments] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slideIds = selected ? [...(input.selectedSlideIds ?? [input.slideId])] : undefined;
  const mayTakeNotes =
    input.capabilities === undefined || input.capabilities.includes('exportNotes');
  const withoutNotes = removeNotes || !mayTakeNotes;

  const run = () => {
    const trimmed = name.trim();
    if (trimmed === '' || busy) return;
    setBusy(true);
    /* the new tab opens on the click, while the gesture is live: a window opened after the
       server has answered is a popup the browser blocks (measured in headless Chromium) */
    const tab = window.open('', '_blank');
    input
      .dispatch('deck.copy', {
        id: input.deckId,
        name: trimmed,
        ...(slideIds === undefined ? {} : { slideIds }),
        ...(version === undefined ? {} : { atRevision: version.revision }),
        ...(withoutNotes ? { removeNotes: true } : {}),
        ...(copyComments ? { copyComments: true } : {}),
        baseRevision: input.revision,
      })
      .then((result) => {
        /* deck.copy answers deckId (packages/schema actions.ts); the old id read opened nothing */
        const answer = result as { deckId?: string; id?: string };
        const id = answer.deckId ?? answer.id;
        shell.closeDialog();
        if (id !== undefined) {
          const path = `/edit/${encodeURIComponent(id)}`;
          if (tab) tab.location.href = path;
          else if (input.navigate) input.navigate(path, true);
          else window.open(path, '_blank', 'noopener');
        } else tab?.close();
        shell.say(`Copied as ${trimmed}`);
      })
      .catch((err: unknown) => {
        tab?.close();
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setBusy(false));
  };

  const nameTip = tipProps({
    name: DIALOGS.makeCopy.name,
    doc: 'The title of the copy; Enter makes it',
    key: 'Enter',
  });
  return (
    <Dialog
      title={DIALOGS.makeCopy.title}
      lead={
        selected
          ? `${slideIds?.length ?? 0} selected slide${(slideIds?.length ?? 0) === 1 ? '' : 's'}`
          : version !== undefined
            ? versionLead(version)
            : undefined
      }
      onClose={shell.closeDialog}
      control="dialog.makeCopy"
      cancel
      cancelLabel={DIALOGS.makeCopy.cancel}
      actions={[
        {
          label: DIALOGS.makeCopy.ok,
          primary: true,
          disabled: busy || name.trim() === '',
          onClick: run,
          control: 'dialog.makeCopy.ok',
          doc: 'Makes the copy and opens it in a new tab',
        },
      ]}
    >
      <DialogField label={DIALOGS.makeCopy.name}>
        <input
          type="text"
          value={name}
          autoFocus
          aria-label={DIALOGS.makeCopy.name}
          data-control="dialog.makeCopy.name"
          autoComplete="off"
          {...nameTip}
          onFocus={(event) => {
            nameTip.onFocus(event);
            event.currentTarget.select();
          }}
          onChange={(event) => setName(event.target.value)}
        />
      </DialogField>
      <DialogCheck
        label={DIALOGS.makeCopy.removeNotes}
        checked={withoutNotes}
        onChange={setRemoveNotes}
        disabled={!mayTakeNotes}
        control="dialog.makeCopy.removeNotes"
        doc={
          mayTakeNotes
            ? 'The copy carries no speaker notes'
            : 'Your access to this presentation leaves its speaker notes out of the copy'
        }
      />
      {input.comments !== undefined &&
      (input.capabilities === undefined || input.capabilities.includes('readComments')) ? (
        <DialogCheck
          label={DIALOGS.makeCopy.copyComments}
          checked={copyComments}
          onChange={setCopyComments}
          control="dialog.makeCopy.copyComments"
          doc="The threads travel with the copy; off, the copy starts clean"
        />
      ) : null}
      {error !== null ? (
        <p className="ts-dialog-error" role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
