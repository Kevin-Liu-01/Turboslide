import { installFeel } from '@turboslide/chrome/feel';
import { attachTip } from '@turboslide/chrome/tip';
import { readTheme, setDocumentTheme } from '@turboslide/viewer/theme-state';

import { attachAppearance } from './appearance';
import { attachAvatarStack } from './avatar-stack';
import { attachFaq } from './faq-shots';
import { attachChapterBox } from './frame-boxes';
import { attachHero } from './hero-covers';
import { attachRooms } from './rooms';
import { attachSignInSlot } from './sign-in-slot';
import { attachThemeShow } from './theme-show';

/**
 * The site pages' one script: /home, /features, /faq and /about are static Pages Router documents
 * that load no module of the app and no React (`unstable_runtimeJS: false`), and this one file,
 * bundled on its own by scripts/build-site-script.mjs, attaches every behaviour a page has to the
 * markup the server drew, through the same functions the components call: the room that follows the
 * slide on screen, the hero's covers and live editor with the title's presses, the chapters' editors, the
 * themes, the avatar rows, the bar's theme button and Sign In, the footer's appearance switch,
 * /faq's answers and shots, the tooltips the markup names, and the kit's press and keyboard-only
 * rings (`@turboslide/chrome/feel`). Then the root takes `data-hydrated`. Its links are document
 * navigations; /home's Speculation Rules fetch their pages ahead. It imports no module that imports
 * a stylesheet or React (components/site/graph.test.ts), so the bundle stays plain script.
 */
const root = document.querySelector<HTMLElement>('.ts-site');

if (root !== null) {
  attachRooms(root);
  const covers = root.querySelector<HTMLElement>('[data-hero-covers]');
  const hero = covers === null ? null : attachHero(covers);
  for (const stack of root.querySelectorAll<HTMLElement>('.site-stack'))
    attachAvatarStack(stack, hero?.press);
  for (const chapter of root.querySelectorAll<HTMLElement>('.site-chapter-box'))
    attachChapterBox(chapter);
  const themes = root.querySelector<HTMLElement>('.site-themes');
  if (themes !== null) attachThemeShow(themes);
  for (const button of root.querySelectorAll<HTMLElement>('[data-control="view.theme"]'))
    button.addEventListener('click', () =>
      setDocumentTheme(readTheme() === 'dark' ? 'light' : 'dark'),
    );
  const slot = root.querySelector<HTMLElement>('.site-bar-signin');
  if (slot !== null) attachSignInSlot(slot);
  const appearance = root.querySelector<HTMLElement>('.site-appear');
  if (appearance !== null) attachAppearance(appearance);
  attachFaq(root);
  for (const anchor of root.querySelectorAll<HTMLElement>('[data-tip]'))
    attachTip(anchor, anchor.dataset.tip ?? '');
  installFeel();
  root.setAttribute('data-hydrated', '');
}
