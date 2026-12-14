import { agentSessionRequested } from '../components/agent-search';

// The presenter window's search params (gslides-parity SPEC 9.3): ?screen=1, the address
// docs/spec/SPEC.md 6.10 gave the audience form, and ?agent=1 (docs/archive/rounds/SYNC.md 3.10).

export type PresentSearch = { screen?: 1; agent?: 1 };

export function validatePresentSearch(search: Record<string, unknown>): PresentSearch {
  const out: PresentSearch = {};
  if (search.screen === 1 || search.screen === '1' || search.screen === true) out.screen = 1;
  if (agentSessionRequested(search)) out.agent = 1;
  return out;
}
