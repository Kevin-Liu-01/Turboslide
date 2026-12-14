import { NotFoundPage } from '../components/site/NotFoundPage';

// The page at an address no route serves, and the answer of a `notFound()` that no route group
// catches (gslides-parity SPEC-4 1.10; components/site/NotFoundPage.tsx).

// a default export: the App Router requires one (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function NotFound() {
  return <NotFoundPage />;
}
