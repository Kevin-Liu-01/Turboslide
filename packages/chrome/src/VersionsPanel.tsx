import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import type { Version } from '@turboslide/schema/mutations';

import type { EditorDispatch } from './dispatch';
import { authorName } from './dispatch';
import type { IdentityView } from './editor-shell';
import { Icon } from './icons';
import { cn } from './lib/cn';
import { Menu } from './Menu';
import { DEFAULT_MENU_CONTEXT, isPresent, itemById } from './menus/model';
import type { MenuContext, MenuItem } from './menus/model';
import { PANELS, stubClause } from './menus/strings';
import { IdentityChip, TrustMark, nameOf, trustMarkOf, trustWordOf } from './presence/IdentityChip';
import { ToolButton } from './ToolButton';
import { tipProps } from './Tooltip';
import {
  MARKS_PER_WINDOW,
  groupVersions,
  identityOfAuthor,
  isLegacyAuthor,
  namedCap,
} from './versions-model';
import type { VersionWindow } from './versions-model';

import './VersionsPanel.css';

/**
 * The versions list and, with `history`, the Version history panel: the records grouped by day,
 * newest first, and inside a day by a 15 minute window whose row shows up to four author marks and
 * the change count and opens to its records; a named record stands alone. Each record carries its
 * author's mark, name and trust word, or the verified badge after an account's name (the author
 * `studio` collapses into "Earlier edits"). Restore and More stand at the end of a pointed or
 * focused row; More lists Restore this version, Name this version, Make a copy (at that version,
 * through `deck.copy { atRevision }`) and the two delete rows as disabled stubs with their clause.
 * Forty versions may be named; past that a sentence names the oldest. Show changes selects a
 * version and the shell runs `version.diff` against its predecessor and marks the slide. Restore
 * is a mutation through version.restore with the current baseRevision, so it is undoable. Nothing
 * here reads or writes the log: the studio passes it and the dispatcher acts. Without `history`
 * the component is the inspector's form: a note field with Save and the flat list.
 */
export type VersionsPanelProps = {
  versions: ReadonlyArray<Version>;
  revision: number;
  dispatch: EditorDispatch;
  /** inside the inspector: no head of its own */
  embedded?: boolean;
  /** the Version history panel form */
  history?: boolean;
  /** Make a copy at a version: opens the Make a copy dialog over that version */
  onMakeCopy?: (version: Version) => void;
  /** Name current version opens the chrome's dialog; the inline field without it */
  onNameCurrent?: () => void;
  /** the resolved identities of the records' authors, by principal id */
  identities?: Readonly<Record<string, IdentityView>>;
  /** this browser's own identity: its rows read You */
  me?: IdentityView;
  /** Show changes: the checkbox's state and the selected version */
  showChanges?: boolean;
  selected?: Version | null;
  onShowChanges?: (on: boolean) => void;
  onSelect?: (version: Version | null) => void;
  /**
   * The shell's menu context: the Show changes row
   * (`file.versionHistory.showChanges`, parked with `advanced: true`) and the two Later delete
   * rows of a version's More menu are drawn only while `isPresent` says so, which is while Tools
   * > Advanced tools is on. The default context is the switch off, so a panel mounted without one
   * (the embedded form, a test) draws neither.
   */
  menuContext?: MenuContext;
  className?: string;
};

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  /* the hour without a leading zero, "Oct 1, 6:45 PM" */
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** A window's time: one time when its start and end read the same minute, else "12:37 PM to 12:38 PM". */
export function windowTime(from: string, to: string): string {
  const start = formatTime(from);
  const end = formatTime(to);
  return start === end ? start : `${start} to ${end}`;
}

/** The day heading of a version: Today, Yesterday, or the date. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(date, now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString([], {
    month: 'long',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

/** The versions newest first, grouped by day; named only when asked. */
export function groupByDay(
  versions: ReadonlyArray<Version>,
  namedOnly: boolean,
): Array<{ day: string; versions: Version[] }> {
  const rows = [...versions].reverse().filter((version) => !namedOnly || version.note !== '');
  const out: Array<{ day: string; versions: Version[] }> = [];
  for (const version of rows) {
    const day = dayLabel(version.createdAt);
    const last = out[out.length - 1];
    if (last !== undefined && last.day === day) last.versions.push(version);
    else out.push({ day, versions: [version] });
  }
  return out;
}

const MORE_ITEMS: ReadonlyArray<MenuItem> = [
  /* Restore first: the row's button is drawn on hover and focus
     alone, so the menu is where a keyboard reader finds it; absent on the current version */
  {
    id: 'version.restore',
    label: PANELS.versionHistory.restore,
    status: 'now',
    doc: 'Brings the presentation back to this version; Undo returns',
    effect: { kind: 'client', handler: 'runAction' },
  },
  {
    id: 'version.name',
    label: PANELS.versionHistory.name,
    status: 'now',
    effect: { kind: 'client', handler: 'runAction' },
  },
  {
    id: 'version.copy',
    label: PANELS.versionHistory.copy,
    status: 'now',
    effect: { kind: 'client', handler: 'runAction' },
  },
  /* present and disabled with the clause */
  { ...itemById('file.versionHistory.deleteOlder'), dividerBefore: true },
  itemById('file.versionHistory.deleteHistory'),
];

export function VersionsPanel({
  versions,
  revision,
  dispatch,
  embedded = false,
  history = false,
  onMakeCopy,
  onNameCurrent,
  identities,
  showChanges = false,
  selected = null,
  onShowChanges,
  onSelect,
  menuContext = DEFAULT_MENU_CONTEXT,
  me,
  className,
}: VersionsPanelProps) {
  /* the author's name: You for this browser's own records, the display name otherwise; an
     agent author with a name of its own reads it (the assistant's accept writes as "Assistant"), where the presence chips word an agent by its run (nameOf) */
  const authorWord = (identity: IdentityView): string => {
    /* the reader's own row by either of their ids: a
       record written before the sign in carries the anonymous id, which the payload's view
       resolves to the account (accountId), and the reader may be either id */
    if (
      me !== undefined &&
      (identity.principalId === me.principalId ||
        (identity.accountId !== undefined && identity.accountId === me.principalId) ||
        (me.accountId !== undefined && me.accountId === identity.principalId) ||
        (identity.accountId !== undefined && identity.accountId === me.accountId))
    )
      return 'You';
    if (identity.trust === 'agent' && identity.name !== undefined && identity.name !== 'Agent')
      return identity.name;
    return nameOf(identity);
  };
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [namedOnly, setNamedOnly] = useState(false);
  const [more, setMore] = useState<{ version: Version; anchor: HTMLElement } | null>(null);
  const [naming, setNaming] = useState<{ version: Version; value: string } | null>(null);
  /* the windows the seller opened, and the ones the seller folded: the newest window is open by
     default, the older ones fold until clicked */
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [namingCurrent, setNamingCurrent] = useState<string | null>(null);
  const rows = [...versions].reverse();
  const listRef = useRef<HTMLDivElement>(null);

  const run = (promise: Promise<unknown>, done: string) => {
    setBusy(true);
    setNotice(null);
    promise
      .then(() => setNotice(done))
      .catch((error: unknown) => setNotice(error instanceof Error ? error.message : String(error)))
      .finally(() => setBusy(false));
  };

  const cap = namedCap(versions);
  const saveNamed = (trimmed: string) => {
    if (trimmed === '' || busy) return;
    if (cap.full) {
      setNotice(PANELS.versionHistory.namedCap(cap.oldest ?? ''));
      return;
    }
    run(dispatch('version.save', { note: trimmed }), `Saved the version ${trimmed}`);
  };

  const save = () => {
    const trimmed = note.trim();
    if (trimmed === '' || busy) return;
    saveNamed(trimmed);
    setNote('');
  };

  const onNoteKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      save();
    }
  };

  const restore = (version: Version) => {
    if (busy) return;
    run(
      dispatch('version.restore', { n: version.n, baseRevision: revision }),
      history
        ? `Restored the version of ${formatWhen(version.createdAt)}`
        : `Restored version ${version.n}`,
    );
  };

  const noteTip = tipProps({
    name: 'Version note',
    doc: 'Names the version to save; Enter saves it.',
    key: 'Enter',
  });

  const toggleWindow = (key: string, expanded: boolean) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (expanded) next.delete(key);
      else next.add(key);
      return next;
    });
    setClosed((prev) => {
      const next = new Set(prev);
      if (expanded) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const versionRow = (version: Version, inWindow: boolean) => {
    const current = version.revision === revision;
    const identity = identityOfAuthor(version.author, identities);
    const legacy = isLegacyAuthor(identity);
    /* the word after the author: " · guest" for a typed name; a verified account draws the badge
       after the author span instead, outside it so it never truncates */
    const trust = trustMarkOf(identity) === null ? trustWordOf(identity) : null;
    const picked = selected?.n === version.n;
    return (
      <li
        key={version.n}
        className={cn(
          'ts-version',
          version.note !== '' && 'is-named',
          current && 'is-current',
          inWindow && 'is-in-window',
          picked && 'is-picked',
        )}
        data-version={version.n}
        data-author={identity.principalId}
        aria-selected={onSelect ? picked : undefined}
      >
        <span className="ts-version-mark" aria-hidden={legacy ? 'true' : undefined}>
          {legacy ? (
            <span className="ts-chip is-blank ts-chip-24" />
          ) : (
            <IdentityChip identity={identity} size={24} />
          )}
        </span>
        <span className="ts-version-body">
          {naming?.version.n === version.n ? (
            <input
              className="pt-field ts-versions-note"
              type="text"
              value={naming.value}
              autoFocus
              aria-label={PANELS.versionHistory.name}
              data-control={`versionHistory.${version.n}.name`}
              {...tipProps({
                name: PANELS.versionHistory.name,
                doc: 'Enter saves the name',
                key: 'Enter',
              })}
              onChange={(event) => setNaming({ version, value: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  const trimmed = naming.value.trim();
                  setNaming(null);
                  if (trimmed !== '') saveNamed(trimmed);
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setNaming(null);
                }
              }}
              onBlur={() => setNaming(null)}
            />
          ) : (
            <button
              type="button"
              className="ts-version-note ts-version-pick"
              data-control={`versionHistory.${version.n}.pick`}
              onClick={() => onSelect?.(picked ? null : version)}
              {...tipProps({
                name: version.note !== '' ? version.note : formatWhen(version.createdAt),
                doc: showChanges
                  ? 'Shows this version’s changes on the slide'
                  : 'Selects this version',
              })}
            >
              {version.note !== ''
                ? version.note
                : inWindow
                  ? formatTime(version.createdAt)
                  : formatWhen(version.createdAt)}
            </button>
          )}
          {/* a named row reads its time and author; an unnamed one the author and the count */}
          <span className="ts-version-meta">
            {version.note !== '' ? `${formatWhen(version.createdAt)} · ` : ''}
            <span className="ts-version-author" data-author-word={authorWord(identity)}>
              {authorWord(identity)}
              {trust !== null && authorWord(identity) !== 'You' ? ` · ${trust}` : ''}
            </span>
            <TrustMark identity={identity} />
            {version.mutations.length === 0
              ? ' · named'
              : version.note === ''
                ? ` · ${PANELS.versionHistory.changes(version.mutations.length)}`
                : ''}
            {current ? ' · current' : ''}
          </span>
        </span>
        <span className="ts-version-tools">
          {!current ? (
            <ToolButton
              icon="arrow-uturn-left"
              title={PANELS.versionHistory.restore}
              doc="Brings the presentation back to this version. Undo returns"
              ariaLabel={`${PANELS.versionHistory.restore} ${version.note !== '' ? version.note : formatWhen(version.createdAt)}`}
              className="ts-version-restore"
              control={`versionHistory.${version.n}.restore`}
              onClick={() => restore(version)}
            />
          ) : null}
          <ToolButton
            icon="ellipsis-vertical"
            title="More"
            doc="Name this version, Make a copy"
            ariaLabel={`More for the version of ${formatWhen(version.createdAt)}`}
            className="ts-version-more"
            control={`versionHistory.${version.n}.more`}
            onClick={() => {
              const el = listRef.current?.querySelector<HTMLElement>(
                `[data-control="versionHistory.${version.n}.more"]`,
              );
              if (el)
                setMore((state) =>
                  state?.version.n === version.n ? null : { version, anchor: el },
                );
            }}
          />
        </span>
      </li>
    );
  };

  const windowRow = (window: VersionWindow, newest: boolean) => {
    const single = window.versions.length === 1 || window.named;
    if (single) return window.versions.map((version) => versionRow(version, false));
    const expanded = closed.has(window.key) ? false : newest || open.has(window.key);
    const marks = window.authors.slice(0, MARKS_PER_WINDOW);
    const more = window.authors.length - marks.length;
    return (
      <li
        key={window.key}
        className={cn('ts-version-window', expanded && 'is-open')}
        data-window={window.key}
      >
        <button
          type="button"
          className="ts-version-window-row"
          aria-expanded={expanded}
          data-control={`versionHistory.window.${window.key}`}
          onClick={() => toggleWindow(window.key, expanded)}
          {...tipProps({
            name: windowTime(window.from, window.to),
            doc: `${window.versions.length} versions by ${window.authors.length === 1 ? 'one person' : `${window.authors.length} people`}; click to list them`,
          })}
        >
          <span className="ts-version-marks" aria-label={window.authors.map(authorWord).join(', ')}>
            {marks.map((identity) =>
              isLegacyAuthor(identity) ? (
                <span key={identity.principalId} className="ts-chip is-blank ts-chip-24" />
              ) : (
                <IdentityChip key={identity.principalId} identity={identity} size={24} />
              ),
            )}
            {more > 0 ? <span className="ts-version-marks-more">+{more}</span> : null}
          </span>
          <span className="ts-version-body">
            <span className="ts-version-note">{windowTime(window.from, window.to)}</span>
            <span className="ts-version-meta">
              {window.authors.map(authorWord).join(', ')} ·{' '}
              {PANELS.versionHistory.changes(window.changes)}
            </span>
          </span>
          <span className="ts-version-window-chevron" aria-hidden="true">
            <Icon name="chevron-down" />
          </span>
        </button>
        {expanded ? (
          <ul className="ts-versions-list is-window">
            {window.versions.map((version) => versionRow(version, true))}
          </ul>
        ) : null}
      </li>
    );
  };

  if (history) {
    const days = groupVersions(versions, identities, namedOnly);
    const showChangesItem = itemById('file.versionHistory.showChanges');
    return (
      <div
        className={cn('ts-versions is-history', className)}
        data-count={versions.length}
        data-show-changes={showChanges ? '' : undefined}
        ref={listRef}
      >
        <div className="ts-versions-tools">
          <label
            className="ts-versions-named"
            {...tipProps({
              name: PANELS.versionHistory.onlyNamed,
              doc: 'Hides the versions every edit writes',
            })}
          >
            <span>{PANELS.versionHistory.onlyNamed}</span>
            <input
              type="checkbox"
              className="pt-switch"
              checked={namedOnly}
              data-control="versionHistory.namedOnly"
              onChange={(event) => setNamedOnly(event.target.checked)}
            />
          </label>
          {namingCurrent === null ? (
            <button
              type="button"
              className="pt-ib is-text is-soft"
              data-control="versionHistory.nameCurrent"
              data-menu-item="file.versionHistory.nameCurrent"
              onClick={() => (onNameCurrent ? onNameCurrent() : setNamingCurrent(''))}
              {...tipProps({
                name: PANELS.versionHistory.nameCurrent,
                doc: `Up to ${40} named versions`,
              })}
            >
              <span className="pt-lb">{PANELS.versionHistory.nameCurrent}</span>
            </button>
          ) : (
            <input
              className="pt-field ts-versions-note"
              type="text"
              value={namingCurrent}
              autoFocus
              aria-label={PANELS.versionHistory.nameCurrent}
              data-control="versionHistory.nameCurrent.field"
              {...tipProps({
                name: PANELS.versionHistory.nameCurrent,
                doc: 'Enter saves the name',
                key: 'Enter',
              })}
              onChange={(event) => setNamingCurrent(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  const trimmed = namingCurrent.trim();
                  setNamingCurrent(null);
                  saveNamed(trimmed);
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setNamingCurrent(null);
                }
              }}
              onBlur={() => setNamingCurrent(null)}
            />
          )}
        </div>
        {notice ? (
          <p className="ts-versions-notice" role="status">
            {notice}
          </p>
        ) : null}
        {days.length === 0 ? (
          <p className="ts-versions-empty">
            {namedOnly ? 'No named versions yet' : 'No versions yet'}
          </p>
        ) : null}
        {days.map((day, dayIndex) => (
          <section key={day.day} className="ts-versions-day" aria-label={day.day}>
            <h3 className="ts-versions-day-head">{day.day}</h3>
            <ul className="ts-versions-list">
              {day.windows.flatMap((window, windowIndex) =>
                windowRow(window, dayIndex === 0 && windowIndex === 0),
              )}
            </ul>
          </section>
        ))}
        {more !== null ? (
          <Menu
            items={
              more.version.revision === revision
                ? MORE_ITEMS.filter((item) => item.id !== 'version.restore')
                : MORE_ITEMS
            }
            context={menuContext}
            /* the two delete rows are contextOnly rows of the File menu's model (
               present here and disabled with their clause); without this flag the Menu drops
               them, and with the switch off `isPresent` hides them */
            includeContextOnly
            label="More"
            anchor={{ kind: 'element', element: more.anchor }}
            placement="below"
            returnFocusTo={more.anchor}
            onSelect={(item) => {
              if (item.id === 'version.restore') restore(more.version);
              if (item.id === 'version.name')
                setNaming({ version: more.version, value: more.version.note });
              if (item.id === 'version.copy') onMakeCopy?.(more.version);
            }}
            onClose={() => setMore(null)}
            id="ts-menu-version-more"
          />
        ) : null}
        {isPresent(showChangesItem, menuContext) ? (
          <label
            className={cn('ts-versions-named ts-versions-foot', showChanges && 'is-on')}
            data-control="versionHistory.showChanges.row"
            {...tipProps({
              name: showChangesItem.label,
              doc: showChangesItem.doc ?? 'Hatches what the selected version changed, by author',
            })}
          >
            <span>{showChangesItem.label}</span>
            <input
              type="checkbox"
              className="pt-switch"
              checked={showChanges}
              data-control="versionHistory.showChanges"
              data-menu-item={showChangesItem.id}
              onChange={(event) => onShowChanges?.(event.target.checked)}
            />
          </label>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn('ts-versions', embedded && 'is-embedded', className)}
      data-count={versions.length}
    >
      {!embedded ? (
        <div className="ts-versions-head">
          <b>Versions</b>
          <span>r{revision}</span>
        </div>
      ) : null}
      <div className="ts-versions-save">
        <input
          className="pt-field ts-versions-note"
          type="text"
          value={note}
          placeholder="Name this version"
          aria-label="Version note"
          data-control="version.save.note"
          disabled={busy}
          {...noteTip}
          onChange={(event) => setNote(event.target.value)}
          onKeyDown={(event) => {
            noteTip.onKeyDown(event);
            onNoteKey(event);
          }}
        />
        <ToolButton
          label="Save"
          title="Save a named version at the current revision"
          doc="Writes version.save with the note; the version appears here and in the palette."
          ariaLabel="Save version"
          control="version.save"
          onClick={save}
        />
      </div>
      {notice ? (
        <p className="ts-versions-notice" role="status">
          {notice}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="ts-versions-empty">
          No versions yet. Every write appends one; Save names one.
        </p>
      ) : (
        <ul className="ts-versions-list">
          {rows.map((version) => (
            <li key={version.n} className={cn('ts-version', version.note !== '' && 'is-named')}>
              <span className="ts-version-n">{version.n}</span>
              <span className="ts-version-body">
                <span className="ts-version-note">
                  {version.note !== ''
                    ? version.note
                    : `write, ${version.mutations.length} mutation${version.mutations.length === 1 ? '' : 's'}`}
                </span>
                <span className="ts-version-meta">
                  {authorName(version.author)} · r{version.revision} ·{' '}
                  {formatWhen(version.createdAt)}
                </span>
              </span>
              <ToolButton
                label="Restore"
                title="Restore"
                doc={`Restores version ${version.n} as a mutation (version.restore), so History undoes it.`}
                ariaLabel={`Restore version ${version.n}`}
                className="ts-version-restore"
                control={`version.restore.${version.n}`}
                onClick={() => restore(version)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The stub sentence of the two delete rows, for the tests. */
export const DELETE_ROWS_CLAUSE = stubClause(
  itemById('file.versionHistory.deleteOlder').stubReason ?? '',
);
