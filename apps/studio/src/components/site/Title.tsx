import { AgentMark } from '@turboslide/chrome/presence/agent-marks';

import { AvatarStack } from './AvatarStack';
import { CARET, TITLE, TITLE_TEXT } from './copy';
import type { OnPress } from './frame-boxes';

/**
 * The landing's h1, "Presentations for people and agents", on two lines that each end with their
 * group: the people's pointers after "people", the agents' marks after "agents" (AvatarStack.tsx).
 * Each word and its row break as one, and the rows stand in the line's flow, so they cover no
 * letter. "people" is set in Katagami Round and "agents" in Katagami Mono, the face of an agent's
 * code. On a phone "Presentations for" takes the first line of three. Claude Code's caret stands
 * after "agents" with the flag the editor gives an agent at work; it is hidden from assistive
 * technology and its words come from `data-flag`, so the h1's text and name stay the sentence.
 */
export function Title({ onPress }: { onPress?: OnPress }) {
  const press = onPress === undefined ? {} : { onPress };
  return (
    <h1 id="site-title" className="t-display" aria-label={TITLE_TEXT}>
      {TITLE.before}{' '}
      <span className="site-h1-group">
        <span className="site-h1-word" data-word="people">
          {TITLE.people}
        </span>
        <AvatarStack kind="people" {...press} />
      </span>
      <br /> {TITLE.and}{' '}
      <span className="site-h1-group">
        <span className="site-h1-word" data-word="agents">
          {TITLE.agents}
        </span>
        <span className="site-caret" aria-hidden="true">
          <span className="site-caret-flag" data-flag={CARET.flag}>
            <AgentMark brand={CARET.brand} size={16} />
          </span>
        </span>
        <AvatarStack kind="agents" {...press} />
      </span>
    </h1>
  );
}
