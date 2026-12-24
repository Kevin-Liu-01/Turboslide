import { describe, expect, test } from 'vitest';

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { lintAlternatesText, lintCss, parseCss } from './css.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

function rulesOf(text: string, file = 'packages/chrome/src/Fixture.css'): string[] {
  return lintCss(file, text).map((f) => f.rule);
}

describe('the CSS parser', () => {
  test('reads each declaration with its selector, line, at-rules and block, comments out', () => {
    const decls = parseCss(
      [
        '/* a { color: red } */',
        '.a,',
        '.b { color: var(--pt-ink); background: url("x;y.png") }',
        '@media (max-width: 1023px) {',
        '  .c > .d { border-radius: 4px; }',
        '}',
        '.e { &:hover { color: red } .f { color: blue } }',
      ].join('\n'),
    );
    expect(decls.map((d) => [d.selector, d.property, d.value, d.line])).toEqual([
      ['.a, .b', 'color', 'var(--pt-ink)', 3],
      ['.a, .b', 'background', 'url("x;y.png")', 3],
      ['.c > .d', 'border-radius', '4px', 5],
      ['.e:hover', 'color', 'red', 7],
      ['.e .f', 'color', 'blue', 7],
    ]);
    expect(decls[2]?.atRules).toEqual(['@media (max-width: 1023px)']);
  });
});

describe('the CSS checks', () => {
  test('css/no-smooth-scroll reads scroll-behavior: smooth and passes auto', () => {
    expect(rulesOf('.pt-book { scroll-behavior: smooth; }')).toEqual(['css/no-smooth-scroll']);
    expect(rulesOf('html { scroll-behavior: auto; }')).toEqual([]);
  });

  test('css/radius passes a rung and arithmetic over --ts-round, and reads a bare length', () => {
    expect(
      rulesOf(
        '.a { border-radius: 0 } .b { border-radius: 50% } .c { border-radius: var(--pt-radius-pill) } .d { border-top-left-radius: calc(var(--pt-radius-slide) + 1px) } .e { border-radius: calc(12px * var(--ts-round)) } .f { border-radius: calc(var(--pt-ctl-h) / 2 * var(--ts-round)) }',
      ),
    ).toEqual([]);
    expect(rulesOf('.a { border-radius: 4px }')).toEqual(['css/radius']);
    expect(rulesOf('.a { border-radius: calc(var(--pt-ctl-h) / 2) }')).toEqual(['css/radius']);
    expect(rulesOf('.a { --ts-card-radius: 4px }')).toEqual(['css/radius']);
    expect(rulesOf(':root { --pt-radius: 14px; --pt-radius-pill: 999px }')).toEqual([]);
  });

  test('css/no-line reads a visible border and passes what the system or a slide needs', () => {
    expect(rulesOf('.a { border: 1px solid var(--pt-ink) }')).toEqual(['css/no-line']);
    expect(rulesOf('.a { border-top: 1px dashed currentColor }')).toEqual(['css/no-line']);
    expect(rulesOf('.a { border-inline-end: 2px solid red }')).toEqual(['css/no-line']);
    expect(rulesOf('.a { border: 0 } .b { border: 2px solid transparent }')).toEqual([]);
    expect(
      rulesOf('@media (forced-colors: active) { .a { border: 1px solid CanvasText } }'),
    ).toEqual([]);
    expect(rulesOf('@media print { .a { border-top: 1px solid #ccc } }')).toEqual([]);
    /* a named line passes in its own file alone */
    const outline = '.ts-remote-outline { border: 2px solid var(--ts-hue) }';
    expect(rulesOf(outline, 'packages/chrome/src/presence/presence.css')).toEqual([]);
    expect(rulesOf(outline)).toEqual(['css/no-line']);
  });

  test('css/mono-outside-code passes code elements and the named code surfaces alone', () => {
    expect(rulesOf('.ts-x code, .ts-x pre { font-family: var(--pt-mono) }')).toEqual([]);
    expect(rulesOf('.ts-x kbd:hover { font: 12px/1 var(--pt-mono) }')).toEqual([]);
    expect(rulesOf('.ts-drawer-label { font-family: var(--pt-mono) }')).toEqual([
      'css/mono-outside-code',
    ]);
    expect(rulesOf('.ts-x code, .ts-y { font-family: monospace }')).toEqual([
      'css/mono-outside-code',
    ]);
    /* a named surface passes in its own file alone: the raw JSON field (config.ts) */
    expect(
      rulesOf(
        'textarea.pt-field.ts-ctl-json-field { font-family: var(--pt-mono) }',
        'packages/chrome/src/inspector/json.css',
      ),
    ).toEqual([]);
    expect(rulesOf('textarea.pt-field.ts-ctl-json-field { font-family: var(--pt-mono) }')).toEqual([
      'css/mono-outside-code',
    ]);
    expect(
      rulesOf(
        '.ts-ctl-json { font-family: var(--pt-mono) }',
        'packages/chrome/src/inspector/json.css',
      ),
    ).toEqual(['css/mono-outside-code']);
    expect(rulesOf(':root { --pt-mono: ui-monospace, Menlo, monospace }')).toEqual([]);
  });

  test('css/no-eyebrow reads uppercase with positive tracking in one rule', () => {
    expect(rulesOf('.a { text-transform: uppercase; letter-spacing: 0.06em }')).toEqual([
      'css/no-eyebrow',
    ]);
    expect(rulesOf('.a { text-transform: uppercase; letter-spacing: 0 }')).toEqual([]);
    expect(rulesOf('.a { text-transform: uppercase } .b { letter-spacing: 0.06em }')).toEqual([]);
  });

  test('css/inter-only reads a face outside Inter, Katagami and their fallbacks', () => {
    expect(
      rulesOf(
        "--x: 1; .a { font-family: 'Inter', 'Inter Fallback', 'Helvetica Neue', Arial, sans-serif }",
      ),
    ).toEqual([]);
    expect(rulesOf('.a { font: var(--ts-body) / 1.55 var(--pt-text) }')).toEqual([]);
    expect(rulesOf('.a { font-family: Georgia, serif }')).toEqual(['css/inter-only']);
    expect(rulesOf("@font-face { font-family: 'Lora'; src: url(l.woff2) }")).toEqual([
      'css/inter-only',
    ]);
    expect(rulesOf("@font-face { font-family: 'Inter'; src: url(i.woff2) }")).toEqual([]);
  });

  test('css/inter-only lets the interface name Katagami and keeps every slide rule in Inter', () => {
    /* the interface's two stacks (packages/chrome/src/brand.css) */
    expect(
      rulesOf(
        ".a { font-family: 'Katagami Text', 'Katagami Text Fallback', 'Helvetica Neue', Arial, sans-serif }",
      ),
    ).toEqual([]);
    expect(rulesOf(".a { font: 500 14px 'Katagami Text', sans-serif }")).toEqual([]);
    /* a slide's rule names Inter or the theme's tokens, never an interface face or token */
    expect(rulesOf('.ts-sheet h1 { font-family: var(--display) }')).toEqual([]);
    expect(rulesOf(".ts-sheet .q { font-family: 'Inter', sans-serif }")).toEqual([]);
    expect(rulesOf(".ts-sheet .q { font-family: 'Katagami Text', sans-serif }")).toEqual([
      'css/inter-only',
    ]);
    expect(rulesOf('.ts-sheet.ts-editor .q { font: 13px/1 var(--pt-text) }')).toEqual([
      'css/inter-only',
    ]);
    expect(rulesOf('.a, .ts-sheet .b { font-family: var(--pt-display) }')).toEqual([
      'css/inter-only',
    ]);
    expect(rulesOf('.ts-sheet-like .b { font-family: var(--pt-display) }')).toEqual([]);
    /* the Katagami faces are declared by the subset script's stylesheet alone */
    const face = "@font-face { font-family: 'Katagami Text'; src: url(k.woff2) }";
    expect(rulesOf(face, 'apps/studio/src/components/site/fonts/katagami.css')).toEqual([]);
    expect(rulesOf(face)).toEqual(['css/inter-only']);
    expect(
      rulesOf(
        "@font-face { font-family: 'Katagami Mono Fallback'; src: local('Menlo Regular') }",
        'apps/studio/src/components/site/fonts/katagami.css',
      ),
    ).toEqual([]);
  });

  test('css/single-rail reads the retired outer rail', () => {
    expect(rulesOf('.a { left: calc(-1 * var(--tc-rail-outer)) }')).toEqual(['css/single-rail']);
    expect(rulesOf('.ts-rail-outer { inline-size: 1px }')).toEqual(['css/single-rail']);
    expect(rulesOf('.ts-rail { inline-size: 1px }')).toEqual([]);
  });

  test('css/radius takes a rung less an inset, corner by corner, and no unknown rung', () => {
    expect(
      rulesOf(
        '.c { border-radius: calc(var(--pt-radius-lg) - 1px) } .d { border-radius: var(--pt-radius-sm) var(--pt-radius-md) 0 0 }',
      ),
    ).toEqual([]);
    expect(rulesOf('.a { border-radius: var(--pt-radius-xl) }')).toEqual(['css/radius']);
  });

  test('css/z-index passes local order under 5 and the layer tokens, and reads every other value', () => {
    expect(
      rulesOf(
        '.a { z-index: 1 } .b { z-index: -1 } .c { z-index: auto } .d { z-index: var(--ts-layer-popover) } .e { z-index: var(--ts-layer-skip) }',
      ),
    ).toEqual([]);
    expect(rulesOf('.ts-menu { z-index: 30 }')).toEqual(['css/z-index']);
    expect(rulesOf('.ts-tip { z-index: 120 }')).toEqual(['css/z-index']);
    expect(rulesOf('.a { z-index: var(--ts-layer-modal) }')).toEqual(['css/z-index']);
    expect(rulesOf('.a { z-index: calc(var(--ts-layer-popover) + 1) }')).toEqual(['css/z-index']);
    /* tokens.css declares the layers; a z-index there is its own */
    expect(rulesOf('.a { z-index: 40 }', 'packages/chrome/src/tokens.css')).toEqual([]);
  });

  test('css/motion-token passes the tokens, a zero, a deck timing and a scroll timeline, and reads every literal', () => {
    expect(
      rulesOf(
        [
          '.a { transition: opacity var(--pt-dur-in) var(--pt-ease), transform var(--pt-dur-spring) var(--pt-spring) }',
          '.b { animation: pt-fade-out var(--pt-dur-out) var(--pt-ease) both }',
          '.c { transition: none } .d { animation: none } .e { transition: inherit }',
          '.f { transition: opacity var(--pt-dur-out) var(--pt-ease), visibility 0s var(--pt-ease) var(--pt-dur-out) }',
          '.g { animation-duration: var(--pt-dur-view); animation-timing-function: var(--pt-ease) }',
          '.h { animation: x calc(var(--ts-change, var(--pt-dur-view)) / 2) var(--pt-ease) calc(var(--ts-change, var(--pt-dur-view)) / 2) both }',
          '.i { transition: transform var(--ts-pointer-ms) linear }',
          '.j { animation: edge linear both; animation-timeline: scroll(root block) }',
          '.k { transition-delay: var(--pt-dur-tint) }',
        ].join('\n'),
      ),
    ).toEqual([]);
    expect(rulesOf('.a { transition: color 120ms var(--pt-ease) }')).toEqual(['css/motion-token']);
    expect(rulesOf('.a { transition: color var(--pt-dur-tint) ease-out }')).toEqual([
      'css/motion-token',
    ]);
    expect(rulesOf('.a { animation: pulse var(--pt-dur-loop) var(--pt-ease) infinite }')).toEqual([
      'css/motion-token',
    ]);
    expect(
      rulesOf('.a { transition: transform var(--pt-dur-in) cubic-bezier(0.2, 0, 0, 1) }'),
    ).toEqual(['css/motion-token']);
    expect(rulesOf('.a { animation: edge linear both }')).toEqual(['css/motion-token']);
    expect(rulesOf('.a { transition: transform var(--ts-change) linear }')).toEqual([
      'css/motion-token',
    ]);
    expect(rulesOf('.a { transition-duration: 90ms }')).toEqual(['css/motion-token']);
    expect(rulesOf('.a { transition-timing-function: ease-in }')).toEqual(['css/motion-token']);
    expect(rulesOf('.a { animation: x calc(var(--pt-dur-in) + 20ms) var(--pt-ease) }')).toEqual([
      'css/motion-token',
    ]);
  });

  test('css/no-shadow passes the ring of spreads and reads a blur or an offset', () => {
    expect(
      rulesOf(
        '.a { box-shadow: var(--pt-ring) } .b { box-shadow: 0 0 0 1px var(--pt-paper), 0 0 0 2px var(--pt-hair-soft) } .c { box-shadow: inset 0 0 0 1px var(--pt-ink) } .d { box-shadow: none }',
      ),
    ).toEqual([]);
    expect(rulesOf('.ts-dialog-card { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18) }')).toEqual([
      'css/no-shadow',
    ]);
    expect(rulesOf('.a { box-shadow: 0 0 12px var(--pt-hair) }')).toEqual(['css/no-shadow']);
    expect(rulesOf('.a { box-shadow: 0 0 0 1px red, 2px 2px 0 0 blue }')).toEqual([
      'css/no-shadow',
    ]);
    /* an inset line with no blur is a rule inside the box, not a shadow */
    expect(rulesOf('.a { box-shadow: inset 0 -1px 0 var(--pt-hair) }')).toEqual([]);
    expect(rulesOf('.a { box-shadow: inset 0 2px 6px var(--pt-hair) }')).toEqual(['css/no-shadow']);
  });

  test('css/scrollbar keeps the one scrollbar in tokens.css and lets another file only hide a bar', () => {
    expect(
      rulesOf(
        '.ts-menubar { scrollbar-width: none } .ts-menubar::-webkit-scrollbar { display: none }',
      ),
    ).toEqual([]);
    expect(rulesOf('.a::-webkit-scrollbar { width: 8px }')).toEqual(['css/scrollbar']);
    expect(rulesOf('.a::-webkit-scrollbar-thumb { background: var(--pt-thumb) }')).toEqual([
      'css/scrollbar',
    ]);
    expect(rulesOf('.a { scrollbar-width: thin }')).toEqual(['css/scrollbar']);
    expect(rulesOf('html { scrollbar-color: var(--pt-thumb) transparent }')).toEqual([
      'css/scrollbar',
    ]);
    expect(
      rulesOf(
        '::-webkit-scrollbar { width: 8px } :root { scrollbar-color: red transparent }',
        'packages/chrome/src/tokens.css',
      ),
    ).toEqual([]);
  });

  test('css/numerals reads tabular figures written by hand outside tokens.css', () => {
    expect(rulesOf('.a { font-variant-numeric: var(--pt-numerals) }')).toEqual([]);
    expect(rulesOf('.a { font-variant-numeric: tabular-nums }')).toEqual(['css/numerals']);
    expect(rulesOf(".a { font-feature-settings: 'tnum' }")).toEqual(['css/numerals']);
    expect(
      rulesOf('.pt-num { font-variant-numeric: tabular-nums }', 'packages/chrome/src/tokens.css'),
    ).toEqual([]);
  });

  test("css/chrome-alternates reads every stylistic set and character variant outside the General Translation theme's files", () => {
    expect(rulesOf(".ts-x { font-feature-settings: 'cv11', 'ss01' }")).toEqual([
      'css/chrome-alternates',
    ]);
    expect(rulesOf(".ts-x { --ts-features: 'ss01' }")).toEqual(['css/chrome-alternates']);
    /* docs/POLISH-2.md 2.3: every ssNN, cvNN, salt, swsh and aalt, not only General Translation's two */
    expect(rulesOf('.pt-button { font-feature-settings: "ss02" }')).toEqual([
      'css/chrome-alternates',
    ]);
    for (const tag of ['ss20', 'cv01', 'cv99', 'salt', 'swsh', 'aalt'])
      expect(rulesOf(`.ts-x { font-feature-settings: '${tag}' 1 }`), tag).toEqual([
        'css/chrome-alternates',
      ]);
    expect(rulesOf('.ts-x { font-variant-alternates: stylistic(x) }')).toEqual([
      'css/chrome-alternates',
    ]);
    expect(rulesOf('.ts-x { font-variant: styleset(open-digits) }')).toEqual([
      'css/chrome-alternates',
    ]);
    expect(rulesOf('.ts-x { font-variant-alternates: normal }')).toEqual([]);
    expect(rulesOf('.ts-x { font-feature-settings: normal }')).toEqual([]);
    /* case, calt and kern are not alternates; the numeric features are css/numerals' */
    expect(rulesOf(".ts-x { font-feature-settings: 'case', 'calt', 'kern' }")).toEqual([]);
    /* the theme's token is read only on a slide */
    expect(rulesOf('.ts-x h1 { font-feature-settings: var(--display-features) }')).toEqual([
      'css/chrome-alternates',
    ]);
    expect(
      rulesOf(
        '.ts-sheet .ts-home-h1, .ts-home-h2 { font-feature-settings: var(--display-features) }',
      ),
    ).toEqual(['css/chrome-alternates']);
    expect(
      rulesOf(
        '.ts-sheet .ts-home-h1,\n.ts-sheet .ts-home-h2 { font-feature-settings: var(--display-features) }',
        'apps/studio/src/routes/home.css',
      ),
    ).toEqual([]);
    expect(
      rulesOf(
        ".ts-sheet h1 { font-feature-settings: 'cv11', 'ss01' }",
        'packages/theme/src/gt-ink-paper/sheet.css',
      ),
    ).toEqual([]);
  });

  test('css/chrome-alternates reads the generated brand sources as text, and nothing else reads them', () => {
    const old =
      '<svg><text font-weight="500" style="font-feature-settings:\'cv11\',\'ss01\'">Turboslide</text></svg>';
    expect(lintAlternatesText('packages/theme/brand/wordmark.svg', old)).toMatchObject([
      { rule: 'css/chrome-alternates', line: 1 },
    ]);
    const card =
      "<style>\nbody { color: var(--pt-ink); font-feature-settings: 'cv11', 'ss01'; }\n</style>";
    expect(lintAlternatesText('packages/theme/brand/og-template.html', card)).toMatchObject([
      { rule: 'css/chrome-alternates', line: 2 },
    ]);
    expect(
      lintAlternatesText('packages/theme/brand/og-template.html', '<!-- cv11 and ss01 -->'),
    ).toEqual([]);
    /* the committed sources since P2-F#3 */
    for (const file of [
      'packages/theme/brand/wordmark.svg',
      'packages/theme/brand/og-template.html',
    ])
      expect(lintAlternatesText(file, readFileSync(resolve(ROOT, file), 'utf8')), file).toEqual([]);
    /* a stylesheet under an alternates root is read by this rule alone */
    expect(rulesOf('.x { border-radius: 3px; z-index: 40 }', 'packages/theme/brand/x.css')).toEqual(
      [],
    );
  });

  test('each finding names the file, the line and the declaration', () => {
    const [finding] = lintCss(
      'packages/viewer/src/BookView.css',
      '\n.pt-book {\n  scroll-behavior: smooth;\n}',
    );
    expect(finding).toMatchObject({
      rule: 'css/no-smooth-scroll',
      file: 'packages/viewer/src/BookView.css',
      line: 3,
      column: 3,
      text: '.pt-book { scroll-behavior: smooth }',
    });
  });
});
