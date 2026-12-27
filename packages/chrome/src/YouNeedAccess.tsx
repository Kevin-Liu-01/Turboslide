import type { FormEvent, ReactNode } from 'react';
import { useState } from 'react';

import type { LinkComponent } from './editor-shell';
import { ACCESS_PAGE, DIALOGS, REFUSALS } from './menus/strings';
import { Select } from './Select';
import { tipProps } from './Tooltip';

import './YouNeedAccess.css';

/**
 * The You need access page: one page for a restricted and a missing deck (HTTP 404), server
 * rendered. The sentence, the links a stranger can use, then the request form, only where the
 * deployment has someone to ask (`requestForm`): a role defaulting to Viewer, an optional message
 * and an email for an anonymous requester. The answer is always "If this presentation exists, its
 * owner has been asked." The route mounts it; with `onRequest` the form posts through the window,
 * else it submits to `action`. `signIn` is the route's sign in block, absent where the deployment
 * offers no method.
 */
export type YouNeedAccessProps = {
  /** the requester has no signed in session: the email field is drawn */
  anonymous: boolean;
  /** the route the form posts to when no `onRequest` is given */
  action?: string;
  onRequest?: (input: { role: string; message: string; email?: string }) => Promise<unknown>;
  /** the sign in block the route renders under the form */
  signIn?: ReactNode;
  /** the browser blocks cookies: the sentence and the sign in path */
  cookiesBlocked?: boolean;
  /**
   * Draw the request form: false while the deployment has no one to ask; undefined draws it,
   * the server rendered page's default before the route knows the mode.
   */
  requestForm?: boolean;
  /** the router's link, so the two links above the form are same document transitions */
  linkComponent?: LinkComponent;
};

/** The two links a stranger can use, in order. */
export const ACCESS_LINKS = [
  {
    to: '/decks',
    label: 'Your Presentations',
    doc: 'Your presentations and the ones shared with you',
  },
  { to: '/new', label: 'New Presentation', doc: 'Starts a blank presentation' },
] as const;

export const ACCESS_WORDS = {
  formHead: 'Ask for access',
  requestAccess: 'Request Access',
  cookies:
    'A share link needs cookies to open. Allow them for this site, or sign in with the address the link was shared with.',
} as const;

export function YouNeedAccess({
  anonymous,
  action,
  onRequest,
  signIn,
  cookiesBlocked = false,
  requestForm = true,
  linkComponent,
}: YouNeedAccessProps) {
  const [role, setRole] = useState('viewer');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    if (!onRequest) return;
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    onRequest({ role, message, ...(anonymous ? { email } : {}) })
      .catch(() => undefined)
      .finally(() => {
        setBusy(false);
        setAsked(true);
      });
  };

  const Link = linkComponent;
  const link = (entry: (typeof ACCESS_LINKS)[number], solid: boolean) => {
    const shared = {
      className: solid ? 'pt-ib is-solid' : 'pt-ib is-soft',
      'data-control': `access.link.${entry.to === '/decks' ? 'decks' : 'new'}`,
      ...tipProps({ name: entry.label, doc: entry.doc }),
    };
    if (Link === undefined)
      return (
        <a key={entry.to} href={entry.to} {...shared}>
          <span className="pt-lb">{entry.label}</span>
        </a>
      );
    return (
      <Link key={entry.to} to={entry.to} preload="intent" {...shared}>
        <span className="pt-lb">{entry.label}</span>
      </Link>
    );
  };

  return (
    <main className="ts-access ts-chrome" data-control="access.page">
      <h1 className="ts-access-title">{ACCESS_PAGE.title}</h1>
      <p className="ts-access-sentence" data-control="access.sentence">
        {REFUSALS.notAvailable}
      </p>
      <nav className="ts-access-links" aria-label="Where to go" data-control="access.links">
        {ACCESS_LINKS.map((entry, index) => link(entry, index === 0 && !requestForm))}
      </nav>
      {cookiesBlocked ? <p className="ts-access-cookies">{ACCESS_WORDS.cookies}</p> : null}
      {requestForm ? (
        <form
          className="ts-access-form"
          method="post"
          action={action}
          onSubmit={submit}
          data-control="access.form"
        >
          <p className="ts-access-form-head">{ACCESS_WORDS.formHead}</p>
          <label className="ts-access-field">
            {/* its hidden input posts `role` before the page hydrates */}
            <Select
              name="role"
              value={role}
              options={[
                { value: 'viewer', label: DIALOGS.share.roles.viewer },
                { value: 'commenter', label: DIALOGS.share.roles.commenter },
                { value: 'editor', label: DIALOGS.share.roles.editor },
              ]}
              label={ACCESS_PAGE.role}
              control="access.role"
              onChange={setRole}
              tip={{ name: ACCESS_PAGE.role, doc: 'What you would like to do' }}
            />
          </label>
          <label className="ts-access-field">
            <textarea
              name="message"
              className="pt-field"
              aria-label={ACCESS_PAGE.message}
              placeholder={ACCESS_PAGE.message}
              rows={3}
              value={message}
              data-control="access.message"
              onChange={(event) => setMessage(event.target.value)}
              {...tipProps({ name: ACCESS_PAGE.message, doc: 'A line for the owner' })}
            />
          </label>
          {anonymous ? (
            <label className="ts-access-field">
              <input
                type="email"
                name="email"
                className="pt-field"
                aria-label={ACCESS_PAGE.email}
                placeholder={ACCESS_PAGE.email}
                required
                value={email}
                autoComplete="email"
                data-control="access.email"
                onChange={(event) => setEmail(event.target.value)}
                {...tipProps({ name: ACCESS_PAGE.email, doc: 'Where the answer reaches you' })}
              />
            </label>
          ) : null}
          <div className="ts-access-actions">
            <button
              type="submit"
              className="pt-ib is-solid"
              disabled={busy || asked}
              data-control="access.request"
              {...tipProps({ name: ACCESS_WORDS.requestAccess, doc: 'Asks the owner' })}
            >
              <span className="pt-lb">{ACCESS_WORDS.requestAccess}</span>
            </button>
            <p className="ts-access-answer" role="status" data-control="access.answer">
              {asked ? REFUSALS.requested : ''}
            </p>
          </div>
        </form>
      ) : null}
      {signIn === undefined || signIn === null ? null : (
        <section className="ts-access-signin" aria-label="Sign in" data-control="access.signIn">
          {signIn}
        </section>
      )}
    </main>
  );
}
