// What every generated control receives. A control draws one field for one ControlSpec,
// names it with the spec's accessible label and data-control id, and reports the new value
// through onChange; InspectorControl validates the value against the field's schema and the
// Inspector turns it into the one block.set or slide.set write. Controls never touch a document.
import type { Asset } from '@turboslide/schema/assets';
import type { AssetId } from '@turboslide/schema/ids';

import type { ControlSpec } from './generate';

export type ControlContext = {
  /** the deck's assets, for the asset picker */
  assets?: Readonly<Record<AssetId, Asset>>;
  /** resolves a twin path under assets/ to a URL the page can load */
  assetUrl?: (path: string) => string;
  /** the live copy lint for a Text field: the messages for a draft value */
  lintText?: (text: string, spec: ControlSpec) => ReadonlyArray<string>;
  /** the typography fields the section draws as rows of its own */
  typographyDrawn?: ReadonlyArray<string>;
};

export type ControlProps = {
  spec: ControlSpec;
  /** the new value at spec.path; undefined removes the field */
  onChange: (value: unknown) => void;
  context?: ControlContext;
  disabled?: boolean;
  /**
   * the id of the words a row draws beside the control, which name it to a person where the
   * control's label carries the block's id for the window API (`t: Align`); a control that takes
   * it names itself by them through aria-labelledby (the typography rows)
   */
  labelledBy?: string;
  /** the words of an option, where a tag of the schema is an id (a font) */
  wordOf?: (option: string | number) => string;
};

/**
 * The word a person reads for an option value: the values are
 * the schema's tags and stay the control's values, and one of them, the `freeform` layout tag, is
 * an engineering word the chrome never shows (menus/strings.ts FORBIDDEN_DEFAULT_VIEW_WORDS), so
 * the option reads "Blank", the layout's name everywhere else in the chrome (the Layout grid, the
 * layout catalog's `blank`). Every other value reads as a label does: its words apart, the first
 * letter a capital.
 */
const OPTION_WORDS: Readonly<Record<string, string>> = { freeform: 'Blank' };

export function optionLabel(option: string | number): string {
  const raw = String(option);
  const known = OPTION_WORDS[raw];
  if (known !== undefined) return known;
  if (!/^[a-z]/.test(raw)) return raw;
  const words = raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** `22` from `'22'` when the options are numbers, else the string itself. */
export function optionValue(
  raw: string,
  options: ReadonlyArray<string | number> | undefined,
): string | number {
  const match = options?.find((option) => String(option) === raw);
  return match ?? raw;
}
