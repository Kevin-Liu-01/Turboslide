import type { Severity } from '@turboslide/schema/findings';

import { Icon } from '../icons';
import { tipProps } from '../Tooltip';

import './lint-mark.css';

/**
 * The mark beside a control whose value breaks a rule: a glyph named by the rule, its severity and
 * the proposal. A control raises it from its own value, the Inspector from the slide's findings.
 */
export type LintMarkProps = {
  rule: string;
  severity: Severity;
  /** the finding's proposal, or the control's own sentence */
  proposal: string;
  className?: string;
};

const SEVERITY_WORD: Record<Severity, string> = { 3: 'must fix', 2: 'should fix', 1: 'polish' };

export function LintMark({ rule, severity, proposal, className }: LintMarkProps) {
  return (
    <span
      className={['ts-lint-mark', className ?? ''].filter(Boolean).join(' ')}
      data-severity={severity}
      data-rule={rule}
      role="img"
      aria-label={`${rule}, ${SEVERITY_WORD[severity]}: ${proposal}`}
      tabIndex={0}
      {...tipProps({
        name: rule,
        doc: `${proposal} Severity ${severity}, ${SEVERITY_WORD[severity]}.`,
      })}
    >
      <Icon name="exclamation" size={14} />
    </span>
  );
}
