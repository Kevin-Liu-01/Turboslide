'use client';

import { useState } from 'react';

import { signInHref } from '@turboslide/chrome/auth/auth-model';
import { AUTH_WORDS } from '@turboslide/chrome/auth/auth-words';
import { tipProps } from '@turboslide/chrome/Tooltip';
import { YouNeedAccess } from '@turboslide/chrome/YouNeedAccess';

import { PageFrame } from '../components/home/PageFrame';
import { readSignInFacts } from '../rpc/sign-in-fns';
import { offersSignIn } from '../components/home/sign-in-facts';
import { useMountEffect } from '../components/useMountEffect';
import { RouterLinkSlot } from './link-slot';

/**
 * The You need access page as the not found page of the deck, edit, present and print routes. The
 * loaders answer null for a missing and a restricted deck alike, so a stranger learns nothing, and
 * this page is the body in both cases. The request goes through `POST /api/share/<deckId>/
 * requestAccess`, which answers one sentence whatever the deck's state. The requester is drawn as
 * anonymous because a page without a payload has no identity either. After hydration the access
 * route's `authorize` field says whether the deployment has someone to ask (the server's HTML
 * keeps the form, so a browser without scripts can ask), and `readSignInFacts` whether this
 * visitor can sign in: then one sentence and Sign In, a link to /signin that comes back here.
 */
export function AccessPage({ deckId }: { deckId: string }) {
  /* the deployment's mode: undefined until read, then whether the form has someone to reach */
  const [requestForm, setRequestForm] = useState<boolean | undefined>(undefined);
  /* whether this visitor can sign in here: false until the deployment answers */
  const [canSignIn, setCanSignIn] = useState(false);
  useMountEffect(() => {
    let live = true;
    readSignInFacts()
      .then((facts) => {
        if (live) setCanSignIn(offersSignIn(facts) && !facts.signedIn);
      })
      .catch(() => undefined);
    fetch(`/api/access/${encodeURIComponent(deckId)}`, {
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as { authorize?: string } | null;
        if (!live) return;
        setRequestForm(body?.authorize !== 'shadow');
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  });
  const onRequest = async (input: { role: string; message: string; email?: string }) => {
    const response = await fetch(`/api/share/${encodeURIComponent(deckId)}/requestAccess`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        id: deckId,
        role: input.role,
        ...(input.message === '' ? {} : { message: input.message }),
        ...(input.email === undefined || input.email === '' ? {} : { email: input.email }),
      }),
    });
    // the page reads the same sentence whatever the answer (SPEC-3 6.8); a refusal is not shown
    if (!response.ok) throw new Error(`request access answered ${response.status}`);
    return response.json() as Promise<unknown>;
  };
  return (
    <PageFrame as="div" className="ts-access-frame" linkComponent={RouterLinkSlot}>
      <YouNeedAccess
        anonymous
        action={`/api/share/${encodeURIComponent(deckId)}/requestAccess`}
        onRequest={onRequest}
        requestForm={requestForm ?? true}
        linkComponent={RouterLinkSlot}
        signIn={
          canSignIn ? (
            <>
              <p className="ts-access-signin-line" data-control="access.signin.line">
                If you were invited by email, sign in with that address.
              </p>
              <div className="ts-access-links">
                <a
                  href={signInHref(`/edit/${deckId}`)}
                  className="pt-ib is-soft"
                  data-control="access.signin.link"
                  {...tipProps({ name: AUTH_WORDS.link.label, doc: AUTH_WORDS.link.doc })}
                >
                  <span className="pt-lb">{AUTH_WORDS.link.label}</span>
                </a>
              </div>
            </>
          ) : undefined
        }
      />
    </PageFrame>
  );
}
