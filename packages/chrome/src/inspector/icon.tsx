import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { ICON_COLORS, ICON_NAMES, isIconName } from '@turboslide/schema/icon-names';
import type { IconColor, IconName } from '@turboslide/schema/icon-names';

import { Glyph, IconGrid, IconPicker } from '../IconPicker';
import { tipProps } from '../Tooltip';
import { usePlate, useStart } from '../usePlate';
import type { ControlProps } from './props';

import './icon.css';

/**
 * An icon field: the current glyph and its name on a button that opens the shared IconPicker. Two
 * field shapes share it: the Icon object { name, color? } and a bare IconName string. The picker's
 * tiles carry `<data-control>.<name>` (and `.none` on an optional field); while the card is closed
 * the tiles stay mounted and hidden, so set(label, 'x-circle') from the window API clicks a tile.
 */
export { Glyph } from '../IconPicker';

type IconValue = { name?: IconName; color?: IconColor };

function readValue(value: unknown): IconValue {
  if (typeof value === 'string') return isIconName(value) ? { name: value } : {};
  if (value !== null && typeof value === 'object') {
    const record = value as { name?: unknown; color?: unknown };
    const name =
      typeof record.name === 'string' && isIconName(record.name) ? record.name : undefined;
    const color =
      typeof record.color === 'string' &&
      (ICON_COLORS as ReadonlyArray<string>).includes(record.color)
        ? (record.color as IconColor)
        : undefined;
    return { ...(name ? { name } : {}), ...(color ? { color } : {}) };
  }
  return {};
}

/** The picker's card, over the panel's rows; it stands under the button until it is placed. */
function IconCard({ anchor, children }: { anchor: HTMLElement; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const start = useStart(anchor, 'below', 8);
  usePlate(card, { layer: 'popover', anchor, side: 'below', align: 'end', gap: 8 });
  return (
    <div ref={card} className="ts-ctl-icon-card pt-float" style={start}>
      {children}
    </div>
  );
}

export function IconControl({ spec, onChange, disabled }: ControlProps) {
  const objectMode = spec.schema.def.type === 'object';
  const value = readValue(spec.value);
  /* the button the card hangs from while it is open */
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const open = anchor !== null;
  /* an optional field offers None, which removes the icon */
  const clearable = spec.optional;

  const write = (next: IconValue) => {
    if (disabled) return;
    if (!objectMode) {
      onChange(next.name);
      return;
    }
    if (next.name === undefined) {
      if (spec.optional) onChange(undefined);
      return;
    }
    onChange({ name: next.name, ...(next.color ? { color: next.color } : {}) });
  };

  return (
    <span className="ts-ctl-icon" role="group" aria-label={spec.label} data-control={spec.control}>
      <button
        type="button"
        className="pt-ib ts-ctl-icon-btn"
        aria-label={`${spec.label} picker`}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-control={`${spec.control}.picker`}
        disabled={disabled}
        onClick={(event) => setAnchor(open ? null : event.currentTarget)}
        {...tipProps({
          name: spec.inspector.label,
          doc: spec.inspector.help ?? 'Opens the symbols',
        })}
      >
        {value.name ? <Glyph name={value.name} size={18} /> : null}
        <span className="ts-ctl-icon-name">{value.name ?? 'None'}</span>
        {value.color ? <span className="ts-ctl-icon-tone">{value.color}</span> : null}
      </button>
      {anchor !== null ? (
        <IconCard anchor={anchor}>
          <IconPicker
            label={spec.label}
            value={value.name}
            control={spec.control}
            onPick={(name) => {
              write({ ...value, name });
              setAnchor(null);
            }}
            onNone={
              clearable
                ? () => {
                    write({ ...value, name: undefined });
                    setAnchor(null);
                  }
                : undefined
            }
            onClose={() => setAnchor(null)}
            tone={
              objectMode
                ? {
                    value: value.color,
                    onChange: (tone) =>
                      write({
                        ...value,
                        ...(tone === undefined ? { color: undefined } : { color: tone }),
                      }),
                  }
                : undefined
            }
          />
        </IconCard>
      ) : (
        <IconGrid
          hidden
          label={spec.label}
          value={value.name}
          names={ICON_NAMES}
          tileControl={spec.control}
          onPick={(name) => write({ ...value, name })}
          onNone={clearable ? () => write({ ...value, name: undefined }) : undefined}
        />
      )}
    </span>
  );
}
