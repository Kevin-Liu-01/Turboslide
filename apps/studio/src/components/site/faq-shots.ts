/**
 * /faq's behaviours on its static load (the site script, site-entry.ts): an address that names a
 * question (`/faq#privacy`, a shot's link) opens its answer, on load and on every hash change, and
 * opening an answer shows the shot it is about in the column beside the list (the answer's
 * `data-shot`, FaqPage.tsx from FAQ_SHOT_FOR, so this module carries none of the page's copy; an
 * answer without one leaves the shot as it is). The server draws every shot, the sharing
 * dialog's alone without `hidden` (FaqPage.tsx), so the column works with no other script and the
 * hidden shots' pictures load when they are first shown. Returns what stops it.
 */
export function attachFaq(page: HTMLElement): () => void {
  const list = page.querySelector<HTMLElement>('.site-faq');
  if (list === null) return () => undefined;
  const open = (): void => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id === '') return;
    const item = list.querySelector<HTMLDetailsElement>(`details[id="${CSS.escape(id)}"]`);
    if (item !== null) item.open = true;
  };
  const show = (shot: string): void => {
    for (const each of page.querySelectorAll<HTMLElement>('[data-faq-shot]'))
      each.hidden = each.dataset.faqShot !== shot;
  };
  /* `toggle` does not bubble, so the list listens in the capture phase */
  const onToggle = (event: Event): void => {
    const item = event.target;
    if (!(item instanceof HTMLDetailsElement) || !item.open) return;
    const shot = item.dataset.shot;
    if (shot !== undefined) show(shot);
  };
  open();
  window.addEventListener('hashchange', open);
  list.addEventListener('toggle', onToggle, true);
  return () => {
    window.removeEventListener('hashchange', open);
    list.removeEventListener('toggle', onToggle, true);
  };
}
