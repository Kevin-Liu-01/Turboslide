import { Dialog } from '../Dialog';
import { useEditorShell } from '../editor-shell-context';
import { DIALOGS } from '../menus/strings';
import { tipProps } from '../Tooltip';

import './Help.css';

/** Help > Help: ten tasks as one line how-tos, and a link to the guides at /docs. */
export const HOW_TOS: ReadonlyArray<{ task: string; how: string }> = [
  {
    task: 'Open a presentation',
    how: 'Click its card on the home page, or press Cmd+O and pick it',
  },
  {
    task: 'Make a copy for a prospect',
    how: 'File > Make a copy > Entire presentation, type the name, press Enter',
  },
  {
    task: 'Change a name across the deck',
    how: 'Edit > Find and replace, type the old and the new name, Replace all',
  },
  {
    task: 'Swap a logo',
    how: 'Drop the file on the picture, or right-click it and choose Replace image',
  },
  {
    task: 'Add, duplicate, delete and reorder slides',
    how: 'Ctrl+M adds, Cmd+D duplicates, Delete removes, drag a card to move it',
  },
  { task: 'Hide slides that do not apply', how: 'Select the cards, right-click, Skip slide' },
  {
    task: 'Update a table or a big number',
    how: 'Click a cell and type; Tab moves to the next cell',
  },
  {
    task: 'Write a talk track',
    how: 'Click under the slide where it reads Click to add speaker notes',
  },
  {
    task: 'Present over a call',
    how: 'Slideshow arrow > Presenter view; share the slideshow window',
  },
  {
    task: 'Send a PDF or a link',
    how: 'Share > Copy link under View link, or File > Download > PDF Document',
  },
];

export function HelpDialog() {
  const shell = useEditorShell();
  return (
    <Dialog
      title={DIALOGS.help.title}
      onClose={shell.closeDialog}
      width={760}
      control="dialog.help"
      actions={[
        {
          label: 'Done',
          primary: true,
          quiet: true,
          autoFocus: true,
          onClick: shell.closeDialog,
          control: 'dialog.help.done',
          doc: 'Closes the dialog',
        },
      ]}
    >
      <ol className="ts-howto">
        {HOW_TOS.map((row) => (
          <li key={row.task}>
            <b>{row.task}.</b> <span>{row.how}.</span>
          </li>
        ))}
      </ol>
      <a
        href="/docs"
        className="pt-ib is-soft ts-howto-docs"
        target="_blank"
        rel="noopener"
        data-control="dialog.help.docs"
        {...tipProps({ name: 'Documentation', doc: 'Opens the guides in a new tab' })}
      >
        <span className="pt-lb">Documentation</span>
      </a>
    </Dialog>
  );
}
