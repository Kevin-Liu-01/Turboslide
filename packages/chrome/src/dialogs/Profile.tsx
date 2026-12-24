import { useState } from 'react';

import { ConfirmDialog } from '../ConfirmDialog';
import { Dialog } from '../Dialog';
import { useEditorShell } from '../editor-shell-context';
import { HoldButton } from '../FocusHold';
import { ACCOUNT, REFUSALS } from '../menus/strings';
import { pictureUrlAt } from '@turboslide/identity/picture';

import { IdentityChip, TrustMark, nameOf } from '../presence/IdentityChip';
import { meOf } from '../presence/presence-model';
import { tipProps } from '../Tooltip';

import './accounts.css';

/**
 * The profile window: the face and the name with Change name and Change avatar, the sessions with
 * Sign out per row and Sign out everywhere else, an account's agent keys with Revoke, and Delete
 * account, which asks first. Every action runs through the route's account handlers.
 */
export function ProfileDialog() {
  const shell = useEditorShell();
  const account = shell.input.account;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* the confirm is drawn inside the profile window, so the window's focus trap counts it */
  const [deleting, setDeleting] = useState(false);
  const run = (promise: Promise<unknown> | undefined, done?: string) => {
    if (!promise || busy) return;
    setBusy(true);
    setError(null);
    promise
      .then(() => (done === undefined ? undefined : shell.say(done)))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  /* the head reads the one own identity every surface reads */
  const identity = meOf({ account, presence: shell.input.presence }) ?? undefined;
  const sessions = account?.sessions ?? [];
  const tokens = account?.tokens ?? [];
  const trustSentence =
    identity === undefined
      ? ''
      : identity.trust === 'verified' && identity.email !== undefined
        ? ACCOUNT.profile.trust.verified(identity.email)
        : identity.trust === 'guest'
          ? ACCOUNT.profile.trust.guest
          : ACCOUNT.profile.trust.label;
  const when = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });
  };

  return (
    <Dialog
      title={ACCOUNT.profile.title}
      onClose={shell.closeDialog}
      width={560}
      control="dialog.profile"
      className="ts-profile"
      actions={[
        {
          label: 'Done',
          primary: true,
          quiet: true,
          onClick: shell.closeDialog,
          control: 'dialog.profile.done',
          doc: 'Closes the dialog',
        },
      ]}
    >
      {identity === undefined ? (
        <p className="ts-dialog-hint">{REFUSALS.notSignedInOwner}</p>
      ) : (
        <>
          <div className="ts-profile-head" data-control="dialog.profile.head">
            <IdentityChip
              identity={identity}
              size={48}
              self
              pictureUrl={pictureUrlAt(account?.pictureUrl, 128) ?? account?.pictureUrl}
            />
            <span className="ts-profile-who">
              <span className="ts-profile-name">
                {nameOf(identity)}
                <TrustMark identity={identity} />
              </span>
              <span className="ts-profile-sentence" data-control="dialog.profile.trust">
                {trustSentence}
              </span>
            </span>
            <span className="ts-dialog-row-actions">
              <button
                type="button"
                className="pt-ib is-text is-soft"
                data-control="dialog.profile.changeName"
                onClick={() => shell.openDialog('namePrompt')}
                {...tipProps({ name: ACCOUNT.changeName, doc: 'How others see you' })}
              >
                <span className="pt-lb">{ACCOUNT.changeName}</span>
              </button>
              <button
                type="button"
                className="pt-ib is-text is-soft"
                data-control="dialog.profile.changeAvatar"
                onClick={() => shell.openDialog('avatarBuilder')}
                {...tipProps({
                  name: ACCOUNT.changeAvatar,
                  doc: 'Initials, a pattern from your name, or a picture',
                })}
              >
                <span className="pt-lb">{ACCOUNT.changeAvatar}</span>
              </button>
            </span>
          </div>

          <section className="ts-profile-section" aria-label={ACCOUNT.profile.sessions}>
            <div className="ts-profile-section-head">
              <h3 className="ts-dialog-part">{ACCOUNT.profile.sessions}</h3>
              {account?.signedIn === true && sessions.length > 1 ? (
                <HoldButton
                  className="pt-ib is-text is-soft"
                  disabled={busy}
                  data-control="dialog.profile.signOutOthers"
                  onClick={() =>
                    run(account.signOut?.('all'), ACCOUNT.profile.signedOutWithinMinute)
                  }
                  {...tipProps({
                    name: ACCOUNT.profile.signOutEverywhereElse,
                    doc: 'Every other browser signs out within a minute; this one stays',
                  })}
                >
                  <span className="pt-lb">{ACCOUNT.profile.signOutEverywhereElse}</span>
                </HoldButton>
              ) : null}
            </div>
            <ul
              className="ts-profile-rows pt-scroll"
              data-control="dialog.profile.sessions"
              data-count={sessions.length}
            >
              {sessions.length === 0 ? (
                <li className="ts-profile-empty">
                  {account?.signedIn === true ? ACCOUNT.profile.thisBrowser : ACCOUNT.notSignedIn}
                </li>
              ) : (
                sessions.map((session) => (
                  <li
                    key={session.id}
                    className="ts-profile-row"
                    data-control={`dialog.profile.session.${session.id}`}
                    data-current={session.current ? '' : undefined}
                  >
                    <span className="ts-profile-row-text">
                      <span className="ts-profile-row-main">
                        {session.browser}
                        {session.platform ? ` · ${session.platform}` : ''}
                        {session.location ? ` · ${session.location}` : ''}
                      </span>
                      <span className="ts-profile-row-meta">
                        {when(session.lastActiveAt)}
                        {session.current ? ` · ${ACCOUNT.profile.thisBrowser}` : ''}
                      </span>
                    </span>
                    <HoldButton
                      className="pt-ib is-text"
                      disabled={busy}
                      data-control={`dialog.profile.session.${session.id}.signOut`}
                      onClick={() =>
                        run(
                          account?.signOut?.(session.id),
                          session.current ? undefined : 'That browser signs out within a minute',
                        )
                      }
                      {...tipProps({
                        name: ACCOUNT.profile.signOut,
                        doc: session.current
                          ? 'Ends the sign in here; your anonymous identity stays'
                          : 'Ends the sign in on that browser within a minute',
                      })}
                    >
                      <span className="pt-lb">{ACCOUNT.profile.signOut}</span>
                    </HoldButton>
                  </li>
                ))
              )}
            </ul>
            {account?.signedIn === true && sessions.length > 1 ? (
              <p className="ts-profile-sentence" data-control="dialog.profile.signOutWithin">
                {ACCOUNT.profile.signedOutWithinMinute}
              </p>
            ) : null}
          </section>

          {account?.signedIn === true ? (
            <section className="ts-profile-section" aria-label={ACCOUNT.profile.keys}>
              <div className="ts-profile-section-head">
                <h3 className="ts-dialog-part">{ACCOUNT.profile.keys}</h3>
                {tokens.length === 0 ? null : (
                  <span className="ts-profile-sentence">{ACCOUNT.profile.keyShownOnce}</span>
                )}
              </div>
              <ul
                className="ts-profile-rows pt-scroll"
                data-control="dialog.profile.tokens"
                data-count={tokens.length}
              >
                {tokens.length === 0 ? (
                  <li className="ts-profile-empty">No keys yet</li>
                ) : (
                  tokens.map((token) => (
                    <li
                      key={token.id}
                      className="ts-profile-row"
                      data-control={`dialog.profile.token.${token.id}`}
                    >
                      <span className="ts-profile-row-text">
                        <span className="ts-profile-row-main">{token.name}</span>
                        <span className="ts-profile-row-meta">
                          {token.scopes.join(', ')} · {when(token.createdAt)}
                          {token.lastUsedAt ? ` · used ${when(token.lastUsedAt)}` : ''}
                        </span>
                      </span>
                      <HoldButton
                        className="pt-ib is-text"
                        disabled={busy || !account.revokeToken}
                        data-control={`dialog.profile.token.${token.id}.revoke`}
                        onClick={() => run(account.revokeToken?.(token.id), 'Key revoked')}
                        {...tipProps({
                          name: ACCOUNT.profile.revoke,
                          doc: 'The key stops working at once',
                        })}
                      >
                        <span className="pt-lb">{ACCOUNT.profile.revoke}</span>
                      </HoldButton>
                    </li>
                  ))
                )}
              </ul>
            </section>
          ) : null}

          {account?.signedIn === true ? (
            <div className="ts-profile-danger">
              <HoldButton
                className="pt-ib is-text"
                disabled={busy || !account.deleteAccount}
                data-control="dialog.profile.deleteAccount"
                onClick={() => setDeleting(true)}
                {...tipProps({
                  name: ACCOUNT.profile.deleteAccount,
                  doc: 'Removes your sessions, avatar and notifications; edits keep their words',
                })}
              >
                <span className="pt-lb">{ACCOUNT.profile.deleteAccount}</span>
              </HoldButton>
              {deleting ? (
                <ConfirmDialog
                  title={ACCOUNT.profile.deleteAccountConfirm.title}
                  sentence={ACCOUNT.profile.deleteAccountConfirm.sentence(
                    identity.email ?? nameOf(identity),
                  )}
                  confirmLabel={ACCOUNT.profile.deleteAccountConfirm.ok}
                  confirmDoc="Deletes your account; your edits stay"
                  control="dialog.profile.deleteAccount.confirm"
                  busy={busy}
                  onConfirm={() => run(account.deleteAccount?.())}
                  onClose={() => setDeleting(false)}
                />
              ) : null}
            </div>
          ) : null}
        </>
      )}
      <p className="ts-dialog-error-row" role="alert" data-control="dialog.profile.error">
        {error ?? ''}
      </p>
    </Dialog>
  );
}
