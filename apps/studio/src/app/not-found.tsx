import '../styles.css';

import { NotFoundPage } from '../components/site/NotFoundPage';

// The page at an address no route serves, and the answer of a `notFound()` that no route group
// catches (gslides-parity SPEC-4 1.10; components/site/NotFoundPage.tsx). It renders under the
// root layout alone, so it loads the app sheet the two groups' layouts load: its box-sizing reset
// sizes the 40 px buttons with their border inside (decks.notfound.sentence-case).

// a default export: the App Router requires one (AGENTS.md, framework exception)
export default function NotFound() {
  return <NotFoundPage />;
}
