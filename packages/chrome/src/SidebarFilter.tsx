import type { KeyboardEvent, RefObject } from 'react';

import { Icon } from './icons';
import { cn } from './lib/cn';
import { tipProps } from './Tooltip';

import './SidebarFilter.css';

export type SidebarFilterProps = {
  value: string;
  onChange: (value: string) => void;
  /** the caller's keys: Escape clears, Enter opens the first match, Down arrow moves into the list */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** `Filter slides` */
  placeholder: string;
  /** the accessible name; the placeholder when absent */
  label?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  /** extra classes on the row */
  className?: string;
};

/**
 * The list's filter: a search field with the magnifier and a clear key while it holds text.
 * Controlled: the caller owns the query and its keys.
 */
export function SidebarFilter({
  value,
  onChange,
  onKeyDown,
  placeholder,
  label,
  inputRef,
  className,
}: SidebarFilterProps) {
  const clear = () => {
    onChange('');
    inputRef?.current?.focus({ preventScroll: true });
  };
  const fieldTip = tipProps({
    name: label ?? placeholder,
    doc: 'Matches the title, the section, the id, the number and the slide text; Enter opens the first match, Down moves into the list.',
    key: 'Enter',
  });
  return (
    <div className={cn('pt-field pt-filter', className)}>
      <label className="pt-filter-field">
        <Icon name="search" />
        <input
          ref={inputRef}
          type="search"
          value={value}
          {...fieldTip}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            fieldTip.onKeyDown(event);
            onKeyDown?.(event);
          }}
          placeholder={placeholder}
          aria-label={label ?? placeholder}
          data-control="sidebar.filter"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
        />
      </label>
      {value ? (
        <button
          type="button"
          className="pt-filter-clear"
          aria-label="Clear the filter"
          onClick={clear}
          {...tipProps({
            name: 'Clear the filter',
            doc: 'Empties the field and shows every slide.',
            key: 'Esc',
          })}
        >
          <Icon name="close" />
        </button>
      ) : null}
    </div>
  );
}
