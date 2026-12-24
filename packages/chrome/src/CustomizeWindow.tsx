import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { motionReduced } from '@turboslide/viewer/reduce-motion';
import { readTheme } from '@turboslide/viewer/theme';

import { chooseAppearance, readAppearance } from './appearance';
import type { Appearance } from './appearance';
import { stampPreferences } from './chrome-preferences';
import { orderTools, resetLook, setLook, useLook } from './customize';
import { SETTINGS_STORAGE } from './editor-shell';
import { Icon } from './icons';
import { useLayer } from './Layer';
import { DEFAULT_LOOK } from './look';
import type { Look } from './look';
import { TOOLBAR_HEAD, TOOLBAR_TAIL_DEFAULT } from './menus/model';
import type { ToolbarControl } from './menus/model';
import { HIDE_MENUS_CONTROL } from './menus/toolbar-tails';
import { Seg } from './Seg';
import type { SegOption } from './Seg';
import { hideTooltip, tipProps } from './Tooltip';

import './CustomizeWindow.css';

/**
 * Customize (docs/redesign/WASH.md 8): the window that changes the interface while the person
 * looks at it. It floats beside the page with no scrim, so every choice is judged on the real
 * thing: the colour field at the top, then the appearance, the corners, the sizes, where each part
 * of the editor stands, the toolbar's own keys, and what moves. View > Customize opens it in the
 * editor and the band's key on the deck list; both draw this one component.
 */
export type CustomizeWindowProps = {
  onClose: () => void;
  appearance: Appearance;
  onAppearance: (value: Appearance) => void;
  /** Match follows the presentation, so a page without one does not offer it */
  canMatch: boolean;
  reduceMotion: boolean;
  showTooltips: boolean;
  onPreference: (key: 'reduceMotion' | 'showTooltips', on: boolean) => void;
  /** the parts the editor shows or hides for itself; absent outside it */
  parts?: {
    slides: boolean;
    onSlides: (on: boolean) => void;
    notes: boolean;
    onNotes: (on: boolean) => void;
  };
};

const option = <T extends string>(value: T, label: string, doc: string): SegOption<T> => ({
  value,
  label,
  title: label,
  doc,
});

const COLOURS = [
  option('slide', 'Slide', 'The interface takes the color of the slide you are on'),
  option('hue', 'Yours', 'One color of your own on every page'),
  option('grey', 'Gray', 'No color in the interface'),
] satisfies SegOption<Look['colour']>[];

const CORNERS = [
  option('round', 'Round', 'Full corners'),
  option('soft', 'Soft', 'Small corners'),
  option('square', 'Square', 'No corners'),
] satisfies SegOption<Look['corners']>[];

const SIZES = [
  option('comfortable', 'Comfortable', 'Large controls with room between them'),
  option('compact', 'Compact', 'Small controls, more slide'),
] satisfies SegOption<Look['size']>[];

const TEXTS = [
  option('small', 'Small', 'Smaller words in the interface'),
  option('normal', 'Normal', 'The default size'),
  option('large', 'Large', 'Larger words in the interface'),
] satisfies SegOption<Look['text']>[];

const SLIDES = [
  option('left', 'Left', 'The slides stand to the left'),
  option('right', 'Right', 'The slides stand to the right'),
  option('bottom', 'Bottom', 'The slides run along the bottom'),
] satisfies SegOption<Look['slides']>[];

const INSPECTORS = [
  option('left', 'Left', 'Format options and the other panels open to the left'),
  option('right', 'Right', 'Format options and the other panels open to the right'),
] satisfies SegOption<Look['inspector']>[];

const OPENS = [
  option('always', 'Always', 'Open whenever the window has room for it'),
  option('asked', 'When Asked', 'Closed until you open it'),
] satisfies SegOption<Look['inspectorOpen']>[];

const TOOLS = [
  option('top', 'Top', 'The toolbar stands over the slide'),
  option('bottom', 'Bottom', 'The toolbar stands under the slide'),
] satisfies SegOption<Look['tools']>[];

const MENUS = [
  option('panel', 'One Key', 'Every menu behind one key'),
  option('row', 'In a Row', 'File, Edit, View and the rest across the top'),
] satisfies SegOption<Look['menus']>[];

/** Where the editor's own slide list may go: any side, or away. */
const SLIDES_OR_NONE: readonly SegOption<Look['slides'] | 'none'>[] = [
  ...SLIDES,
  option('none', 'Hidden', 'The slide has the width to itself'),
];

/** What a listener hears for a hue. */
const HUE_NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Purple', 'Pink'] as const;
export const hueName = (hue: number): string =>
  HUE_NAMES[Math.round((((hue - 25) % 360) + 360) / 45) % HUE_NAMES.length] ?? HUE_NAMES[0];

const STRENGTH_LOW = 0.4;
const STRENGTH_HIGH = 1.6;

/** The colour field: the hue across, how strong it is up. */
function ColourField({ look }: { look: Look }) {
  const field = useRef<HTMLDivElement>(null);
  const move = (event: ReactPointerEvent) => {
    const box = field.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    setLook({
      colour: 'hue',
      hue: Math.min(359, Math.round(x * 360)),
      strength: Math.round((STRENGTH_HIGH - y * (STRENGTH_HIGH - STRENGTH_LOW)) * 20) / 20,
    });
  };
  /* on the slide's colour the first arrow starts from the hue on screen, not the last one kept */
  const hueNow = (): number => {
    if (look.colour === 'hue') return look.hue;
    const shown = document.documentElement.style.getPropertyValue('--ts-room-slide-h');
    const hue = Number(shown);
    return shown === '' || !Number.isFinite(hue) ? look.hue : Math.round(hue);
  };
  return (
    <div
      ref={field}
      className="ts-customize-field"
      data-control="customize.field"
      data-off={look.colour === 'grey' ? '' : undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        move(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);
      }}
    >
      <span className="ts-customize-thumb" aria-hidden="true" />
      <input
        type="range"
        className="ts-customize-range"
        min={0}
        max={359}
        step={1}
        value={look.hue}
        aria-label="Color"
        aria-valuetext={look.colour === 'hue' ? hueName(look.hue) : undefined}
        data-control="customize.hue"
        onKeyDown={(event) => {
          const by = event.shiftKey ? 15 : 3;
          const turn =
            event.key === 'ArrowRight' ? by : event.key === 'ArrowLeft' ? -by : undefined;
          if (turn !== undefined) {
            event.preventDefault();
            setLook({ colour: 'hue', hue: (hueNow() + turn + 360) % 360 });
            return;
          }
          const rise = event.key === 'ArrowUp' ? 0.1 : event.key === 'ArrowDown' ? -0.1 : undefined;
          if (rise === undefined) return;
          event.preventDefault();
          setLook({ strength: strengthOf(look.strength + rise) });
        }}
        onChange={(event) => setLook({ colour: 'hue', hue: Number(event.target.value) })}
      />
      <input
        type="range"
        className="ts-customize-range"
        min={STRENGTH_LOW}
        max={STRENGTH_HIGH}
        step={0.05}
        value={look.strength}
        aria-label="Color strength"
        aria-valuetext={`${Math.round(look.strength * 100)}%`}
        data-control="customize.strength"
        onChange={(event) => setLook({ strength: strengthOf(Number(event.target.value)) })}
      />
    </div>
  );
}

const strengthOf = (value: number): number =>
  Math.round(Math.min(STRENGTH_HIGH, Math.max(STRENGTH_LOW, value)) * 20) / 20;

/** The keys of the toolbar a person may arrange: what stands in it with nothing selected. */
const TOOL_ROWS: ReadonlyArray<{
  id: string;
  label: string;
  tools: ReadonlyArray<ToolbarControl>;
}> = [
  { id: 'head', label: 'Toolbar start', tools: TOOLBAR_HEAD },
  { id: 'tail', label: 'Toolbar tools', tools: TOOLBAR_TAIL_DEFAULT },
].map((row) => ({ ...row, tools: row.tools.filter((tool) => tool.advanced !== true) }));

/** A row of the toolbar's keys: a press hides or shows one, a drag moves it. */
function ToolKeys({
  look,
  label,
  tools,
}: {
  look: Look;
  label: string;
  tools: readonly ToolbarControl[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const places = useRef(new Map<string, { x: number; y: number }>());
  const drag = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const ordered = orderTools(tools, look.toolOrder);
  const key = ordered.map((tool) => tool.control).join();

  /* a key that changed place slides from where it stood */
  useLayoutEffect(() => {
    const next = new Map<string, { x: number; y: number }>();
    for (const el of root.current?.querySelectorAll<HTMLElement>('[data-tool]') ?? []) {
      const id = el.dataset.tool ?? '';
      const now = { x: el.offsetLeft, y: el.offsetTop };
      const was = places.current.get(id);
      next.set(id, now);
      if (was === undefined || (was.x === now.x && was.y === now.y) || motionReduced()) continue;
      el.animate?.(
        [{ transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)` }, { transform: 'none' }],
        { duration: 200, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
      );
    }
    places.current = next;
  }, [key]);

  const place = (id: string, at: number) => {
    const ids = ordered.map((tool) => tool.control);
    const from = ids.indexOf(id);
    /* Hide the menus always closes the bar, so nothing moves past it and it does not move */
    const last = ids.at(-1) === HIDE_MENUS_CONTROL ? ids.length - 2 : ids.length - 1;
    const to = Math.min(last, Math.max(0, at));
    if (from === -1 || from === to || id === HIDE_MENUS_CONTROL) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    const mine = new Set(ids);
    setLook({ toolOrder: [...look.toolOrder.filter((each) => !mine.has(each)), ...ids] });
  };

  const toggle = (id: string) =>
    setLook({
      hiddenTools: look.hiddenTools.includes(id)
        ? look.hiddenTools.filter((each) => each !== id)
        : [...look.hiddenTools, id],
    });

  return (
    <div ref={root} className="ts-customize-tools" role="group" aria-label={label}>
      {ordered.map((tool, index) => {
        const shown = !look.hiddenTools.includes(tool.control);
        const tip = tipProps({
          name: tool.label,
          doc: shown ? 'In the toolbar. Drag to move it' : 'Not in the toolbar',
        });
        return (
          <button
            key={tool.control}
            type="button"
            className={tool.icon === undefined ? 'pt-ib' : 'pt-ib pt-icon'}
            {...tip}
            data-tool={tool.control}
            data-control={tool.control.replace('toolbar.', 'customize.tool.')}
            data-held={held === tool.control ? '' : undefined}
            aria-label={tool.label}
            aria-pressed={shown}
            aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              drag.current = { id: tool.control, x: event.clientX, y: event.clientY, moved: false };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const at = drag.current;
              if (at === null) return;
              if (!at.moved && Math.hypot(event.clientX - at.x, event.clientY - at.y) < 5) return;
              if (!at.moved) {
                at.moved = true;
                setHeld(at.id);
                hideTooltip();
              }
              const box = root.current?.getBoundingClientRect();
              if (box === undefined) return;
              /* the layout's own boxes, so a key still sliding is read where it lands */
              const x = event.clientX - box.left;
              const y = event.clientY - box.top;
              const over = [
                ...(root.current?.querySelectorAll<HTMLElement>('[data-tool]') ?? []),
              ].findIndex(
                (el) =>
                  x >= el.offsetLeft &&
                  x < el.offsetLeft + el.offsetWidth &&
                  y >= el.offsetTop &&
                  y < el.offsetTop + el.offsetHeight,
              );
              if (over !== -1) place(at.id, over);
            }}
            onPointerUp={() => setHeld(null)}
            onPointerCancel={() => {
              drag.current = null;
              setHeld(null);
            }}
            onClick={() => {
              const moved = drag.current?.moved === true;
              drag.current = null;
              if (!moved) toggle(tool.control);
            }}
            onKeyDown={(event) => {
              tip.onKeyDown(event);
              if (!event.altKey) return;
              const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
              if (by === 0) return;
              event.preventDefault();
              place(tool.control, index + by);
            }}
          >
            {tool.control === 'toolbar.textBox' ? (
              /* the letter its key in the toolbar draws (ToolbarHead.tsx) */
              <span className="ts-tb-glyph" aria-hidden="true">
                T
              </span>
            ) : tool.icon === undefined ? (
              <span className="pt-lb">{tool.label}</span>
            ) : (
              <Icon name={tool.icon} />
            )}
          </button>
        );
      })}
    </div>
  );
}

function Choice<T extends string>({
  label,
  control,
  value,
  options,
  onChange,
}: {
  label: string;
  control: string;
  value: T;
  options: readonly SegOption<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="ts-customize-row">
      <span aria-hidden="true">{label}</span>
      <Seg label={label} control={control} value={value} options={options} onChange={onChange} />
    </div>
  );
}

function Toggle({
  label,
  doc,
  control,
  on,
  onChange,
}: {
  label: string;
  doc: string;
  control: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="ts-customize-row">
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        className="pt-switch"
        checked={on}
        data-control={control}
        onChange={(event) => onChange(event.target.checked)}
        {...tipProps({ name: label, doc })}
      />
    </label>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="ts-customize-group" aria-label={title}>
    <h3>{title}</h3>
    {children}
  </section>
);

export function CustomizeWindow({
  onClose,
  appearance,
  onAppearance,
  canMatch,
  reduceMotion,
  showTooltips,
  onPreference,
  parts,
}: CustomizeWindowProps) {
  const look = useLook();
  const root = useRef<HTMLDivElement>(null);
  const grip = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const offset = useRef({ x: 0, y: 0 });
  useLayer(root, { layer: 'dialog', exit: true });

  /* the window takes the focus as it opens and gives it back; the row of a menu that opened it has
     left by then, and its place is the Menus key */
  useEffect(() => {
    const el = root.current;
    if (el === null) return undefined;
    const from = document.activeElement;
    el.focus({ preventScroll: true });
    return () => {
      if (!el.contains(document.activeElement)) return;
      const back =
        from instanceof HTMLElement && from.isConnected && from !== document.body
          ? from
          : document.querySelector<HTMLElement>('[data-control="toolbar.menus"]');
      back?.focus({ preventScroll: true });
    };
  }, []);

  const appearances: SegOption<Appearance>[] = [
    option('light', 'Light', 'Always light'),
    option('dark', 'Dark', 'Always dark'),
    ...(canMatch ? [option('match', 'Deck', 'The presentation’s own appearance')] : []),
    option('system', 'System', 'What this computer is set to'),
  ];

  const changed =
    (Object.keys(DEFAULT_LOOK) as (keyof Look)[]).some((key) =>
      Array.isArray(look[key]) ? look[key].length > 0 : look[key] !== DEFAULT_LOOK[key],
    ) ||
    appearance !== 'system' ||
    reduceMotion ||
    !showTooltips;

  return (
    <div
      ref={root}
      className="ts-customize pt-window"
      role="dialog"
      aria-label="Customize"
      tabIndex={-1}
      data-control="customize"
      /* the page's own keys stay out while the focus is inside, except the ones with a modifier,
         so Undo still undoes the deck. The page listens on the document, as React does */
      onKeyDown={(event) => {
        if (event.metaKey || event.ctrlKey) return;
        event.stopPropagation();
        event.nativeEvent.stopImmediatePropagation();
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <header
        className="ts-customize-head"
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target as Element).closest('button') !== null) return;
          const box = root.current?.getBoundingClientRect();
          if (box === undefined || box.width >= window.innerWidth) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          grip.current = {
            x: event.clientX - offset.current.x,
            y: event.clientY - offset.current.y,
            left: box.left - offset.current.x,
            top: box.top - offset.current.y,
          };
        }}
        onPointerMove={(event) => {
          const at = grip.current;
          const el = root.current;
          if (at === null || el === null) return;
          /* the title stays on the page, so the window can always be taken again */
          const x = Math.min(
            window.innerWidth - 120 - at.left,
            Math.max(120 - el.offsetWidth - at.left, event.clientX - at.x),
          );
          const y = Math.min(
            window.innerHeight - 60 - at.top,
            Math.max(8 - at.top, event.clientY - at.y),
          );
          offset.current = { x, y };
          el.style.translate = `${x}px ${y}px`;
        }}
        onPointerUp={() => (grip.current = null)}
        onPointerCancel={() => (grip.current = null)}
      >
        <h2>Customize</h2>
        <button
          type="button"
          className="pt-ib"
          data-control="customize.reset"
          disabled={!changed}
          onClick={() => {
            resetLook();
            onAppearance('system');
            onPreference('reduceMotion', false);
            onPreference('showTooltips', true);
          }}
          {...tipProps({ name: 'Reset', doc: 'Puts everything here back as it was at first' })}
        >
          Reset
        </button>
        <button
          type="button"
          className="pt-ib pt-icon"
          aria-label="Close"
          data-control="customize.close"
          onClick={onClose}
          {...tipProps({ name: 'Close', key: 'Esc' })}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="ts-customize-body pt-scroll">
        <ColourField look={look} />
        <div className="ts-customize-pair">
          <Seg
            label="Color from"
            control="customize.colour"
            value={look.colour}
            options={COLOURS}
            onChange={(colour) => setLook({ colour })}
          />
          <Seg
            label="Appearance"
            control="customize.appearance"
            value={appearance}
            options={appearances}
            onChange={onAppearance}
          />
        </div>
        <Group title="Style">
          <Choice
            label="Corners"
            control="customize.corners"
            value={look.corners}
            options={CORNERS}
            onChange={(corners) => setLook({ corners })}
          />
          <Choice
            label="Controls"
            control="customize.size"
            value={look.size}
            options={SIZES}
            onChange={(size) => setLook({ size })}
          />
          <Choice
            label="Text"
            control="customize.text"
            value={look.text}
            options={TEXTS}
            onChange={(text) => setLook({ text })}
          />
        </Group>
        <Group title="Editor layout">
          <Choice
            label="Slides"
            control="customize.slides"
            value={parts?.slides === false ? 'none' : look.slides}
            options={parts === undefined ? SLIDES : SLIDES_OR_NONE}
            onChange={(slides) => {
              if (slides !== 'none') setLook({ slides });
              if (parts !== undefined && parts.slides !== (slides !== 'none'))
                parts.onSlides(slides !== 'none');
            }}
          />
          <Choice
            label="Panels"
            control="customize.inspector"
            value={look.inspector}
            options={INSPECTORS}
            onChange={(inspector) => setLook({ inspector })}
          />
          <Choice
            label="Inspector"
            control="customize.inspectorOpen"
            value={look.inspectorOpen}
            options={OPENS}
            onChange={(inspectorOpen) => setLook({ inspectorOpen })}
          />
          <Choice
            label="Menus"
            control="customize.menus"
            value={look.menus}
            options={MENUS}
            onChange={(menus) => setLook({ menus })}
          />
          <Choice
            label="Toolbar"
            control="customize.tools"
            value={look.tools}
            options={TOOLS}
            onChange={(tools) => setLook({ tools })}
          />
          <Toggle
            label="Time of last edit"
            doc="When the presentation last changed, beside its title"
            control="customize.lastEdit"
            on={look.lastEdit === 'words'}
            onChange={(on) => setLook({ lastEdit: on ? 'words' : 'icon' })}
          />
          {parts === undefined ? null : (
            <Toggle
              label="Speaker notes"
              doc="The notes under the slide"
              control="customize.notes"
              on={parts.notes}
              onChange={parts.onNotes}
            />
          )}
        </Group>
        <Group title="Tools">
          {TOOL_ROWS.map((row) => (
            <ToolKeys key={row.id} look={look} label={row.label} tools={row.tools} />
          ))}
        </Group>
        <Group title="Behavior">
          <Toggle
            label="Reduce motion"
            doc="Everything opens, closes and moves at once"
            control="customize.reduceMotion"
            on={reduceMotion}
            onChange={(on) => onPreference('reduceMotion', on)}
          />
          <Toggle
            label="Tooltips"
            doc="A control you point at shows its name and its key"
            control="customize.showTooltips"
            on={showTooltips}
            onChange={(on) => onPreference('showTooltips', on)}
          />
        </Group>
      </div>
    </div>
  );
}

/** The editor's stored settings, read and written by a page that has no editor. */
function storedSettings(): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SETTINGS_STORAGE) ?? '{}');
    return saved !== null && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Customize on a page without the editor: it keeps the same records itself. */
export function PageCustomize({ onClose }: { onClose: () => void }) {
  const [appearance, setAppearance] = useState<Appearance>(readAppearance);
  const [settings, setSettings] = useState(storedSettings);
  const onPreference = useCallback((key: 'reduceMotion' | 'showTooltips', on: boolean) => {
    const next = { ...storedSettings(), [key]: on };
    try {
      localStorage.setItem(SETTINGS_STORAGE, JSON.stringify(next));
    } catch {
      /* the change holds for this page */
    }
    stampPreferences(next);
    if (!on && key === 'showTooltips') hideTooltip();
    setSettings(next);
  }, []);
  return (
    <CustomizeWindow
      onClose={onClose}
      appearance={appearance}
      onAppearance={(value) => {
        setAppearance(value);
        chooseAppearance(value, readTheme());
      }}
      canMatch={appearance === 'match'}
      reduceMotion={settings.reduceMotion === true}
      showTooltips={settings.showTooltips !== false}
      onPreference={onPreference}
    />
  );
}
