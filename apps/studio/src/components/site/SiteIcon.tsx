import {
  ARROW_DOWN_TRAY,
  BOOK_OPEN,
  CHAT_BUBBLE_LEFT_RIGHT,
  CHEVRON_DOWN,
  CODE_BRACKET,
  COMMAND_LINE,
  EXCLAMATION_TRIANGLE,
  Glyph,
  INFORMATION_CIRCLE,
  LIGHT_BULB,
  PENCIL_SQUARE,
  PLUS,
  USER_GROUP,
} from '@turboslide/chrome/glyphs';

/**
 * The solid icons of the site pages and /docs (docs/SITE.md D11): Heroicons 20 solid from the
 * chrome's one icon module, picked by name from its exported constants, so the pages carry the
 * paths they draw and none of the editor's table. Every glyph is `currentColor`, 16 px unless a
 * size is given, and `aria-hidden`: the word beside it is the name.
 */
const SITE_GLYPHS = {
  'arrow-down-tray': ARROW_DOWN_TRAY,
  'book-open': BOOK_OPEN,
  'chat-bubble-left-right': CHAT_BUBBLE_LEFT_RIGHT,
  'chevron-down': CHEVRON_DOWN,
  'code-bracket': CODE_BRACKET,
  'command-line': COMMAND_LINE,
  'exclamation-triangle': EXCLAMATION_TRIANGLE,
  'information-circle': INFORMATION_CIRCLE,
  'light-bulb': LIGHT_BULB,
  'pencil-square': PENCIL_SQUARE,
  plus: PLUS,
  'user-group': USER_GROUP,
} as const;

export type SiteIconName = keyof typeof SITE_GLYPHS;

export function SiteIcon({ name, size = 16 }: { name: SiteIconName; size?: 16 | 20 }) {
  return <Glyph paths={SITE_GLYPHS[name]} size={size} />;
}
