#!/usr/bin/env python3
"""Cut the interface faces from Katagami Text and Katagami Mono (Kevin, 2026-10-30: "use katagami
instead of inter and our mono" on the site; 2026-10-31: "also use more katagami everywhere", so
every route's chrome draws them; 2026-11-01: "make the whole turboslide in katagami text"; the
web-font-optimization brief of 2026-10-30), and the landing title's "people" from Katagami Round
(Kevin, 2026-11-01: "make people use katagami round"). The slides keep their theme's faces:
nothing here reaches a `.ts-sheet`.

Run by hand, never by the build. The output is committed:

  apps/studio/src/components/site/fonts/katagami-{text,mono}-{core,ext}.woff2
  apps/studio/src/components/site/fonts/katagami-round-core.woff2
  apps/studio/src/components/site/fonts/katagami.json   the record: sources, bytes, glyphs, ranges
  apps/studio/src/components/site/fonts/katagami.css     the faces, loaded on every route by
                                                         routes/__root.tsx

Each face is cut to what the interface draws:

  characters  every character in the sources of the chrome, the viewer, the studio's routes,
              editor and components, the docs' content and the list pickers' bullet glyphs (the
              files listed in CONTENT below, less EXCLUDE), plus Latin-1 Supplement, Latin
              Extended-A and the general punctuation block, so new copy rarely needs a rerun
  weights     the wght axis kept whole, 100 to 900 (Mono's ends at 700); limiting it to the 400
              and 500 the stylesheets set saves 15.5 KB on the two core files but rounds the
              outlines at 500 again, which moves the antialiased edges of every heading (the pixel
              diff of 2026-10-30), so it waits for Kevin's approval (the brief: any visual change
              is a regression)
  features    the shaper's defaults (calt, ccmp, locl, kern, mark, mkmk) and the three the
              stylesheets ask for (case, tnum, zero); every stylistic set, character variant and
              the rest are dropped, which the brand lint forbids outside the slides anyway
  hinting     dropped

and split in two: a core file with ASCII, the no-break space, the punctuation most pages draw
(quotes, dashes, the ellipsis, the middle dot, the multiplication sign, the arrows) and the seven
key symbols the menus print on a Mac (KEYS), which every route preloads (routes/__root.tsx), and an
extended file behind its unicode-range that a page downloads only when it draws one of its
characters. Each unicode-range is read from the cut font's cmap. The metric matched fallback
faces (Katagami Text Fallback and Katagami Round Fallback over Arial, Katagami Mono Fallback over
Menlo) come first in the block, so no fallback rule sits between a face's two files.

Katagami Round is the interface's face since 2026-12-24 (docs/redesign/WASH.md 3), at weight 500
alone: the core file is about 15 KB where the whole axis is 36, and every route preloads it.
Katagami Text sets the docs' long reading and is not preloaded elsewhere.

A character the release lacks falls through the stack to the system's face, as it did under
Inter, whose Latin subset lacks the same ones: the half discs of the theme button, the midline
ellipsis, the small triangles and the diagonal arrows of the presenter's text glyphs, the face of
the comment card's reaction button and three of the eleven bullet glyphs (the arrow, the 3D arrow
and the box). Each sits in a box of fixed size, so the fallback moves nothing. The reactions'
emoji draw in the system's colour emoji face; their characters are never in the cut.

Rerun it when the copy gains a character outside the kept blocks, when a stylesheet sets a new
weight or turns on a new OpenType feature, or when Katagami ships a new version. The sources are
the release files of https://katagami.kevinliu.studio/fonts/ (SIL OFL 1.1; the Reserved Font Name
"Source" covers the CJK members only, so the Latin cuts keep their names):

  curl -O https://katagami.kevinliu.studio/fonts/KatagamiText.woff2
  curl -O https://katagami.kevinliu.studio/fonts/KatagamiMono.woff2
  curl -O https://katagami.kevinliu.studio/fonts/KatagamiRound.woff2
  .turboslide/venv/bin/python scripts/fonts/subset-katagami.py --src <folder with the three files>

`--only round` cuts the named faces and keeps the committed files, rules and records of the rest,
for a release that changed one member. `--check` cuts again in memory and exits 1 when a committed
file or the block differs.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'apps/studio/src/components/site/fonts'
CSS = OUT / 'katagami.css'
SOURCE_URL = 'https://katagami.kevinliu.studio/fonts/'

# each face's wght range and files. The interface is set in Katagami Round at 500 and nothing else
# (docs/redesign/WASH.md 3), so that face is pinned there and declared for every weight: a sheet
# that asks for another weight gets the drawn 500, never a synthesized one
FACES = {
    'text': {'file': 'KatagamiText.woff2', 'family': 'Katagami Text', 'weights': (100, 900), 'parts': ('ext', 'core')},
    'mono': {'file': 'KatagamiMono.woff2', 'family': 'Katagami Mono', 'weights': (100, 700), 'parts': ('ext', 'core')},
    'round': {'file': 'KatagamiRound.woff2', 'family': 'Katagami Round', 'weights': (500, 500), 'parts': ('ext', 'core'), 'declared': '100 900'},
}
FEATURES = ['calt', 'ccmp', 'locl', 'kern', 'mark', 'mkmk', 'case', 'tnum', 'zero']

# where the interface's characters come from: the chrome, the viewer, the studio's client code,
# the docs and their content, the agent manifest, and the bullet glyphs the list pickers draw
CONTENT = [
    'packages/chrome/src',
    'packages/viewer/src',
    'apps/studio/src/routes',
    'apps/studio/src/editor',
    'apps/studio/src/components',
    'apps/studio/src/docs',
    'apps/studio/content/docs',
    'scripts/site',
    'packages/agent/generated/manifest.json',
    'packages/schema/src/text.ts',
]
# the Special characters dialog lists some 600 characters a seller inserts into a slide; each tile
# draws its one character at a fixed size, so the dialog adds nothing to the cut
EXCLUDE = {'special-characters-data.ts'}
TEXT = re.compile(r'\.(tsx?|mdx?|json|css)$')

KEEP_BLOCKS = [(0x20, 0x7E), (0xA0, 0xFF), (0x100, 0x17F), (0x2000, 0x206F)]
# the key symbols of a Mac chord (packages/chrome/src/menus/chords.ts MAC_SYMBOLS): Command,
# Control, Option, Shift, Return, Tab and Delete; every menu and the viewer's search chip print them
KEYS = {0x2318, 0x2303, 0x2325, 0x21E7, 0x21A9, 0x21E5, 0x232B}
CORE = set(range(0x20, 0x7F)) | KEYS | {
    0xA0, 0xB7, 0xD7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026,
    0x2190, 0x2191, 0x2192, 0x2193,
}

# English letter frequencies with the space, for the average advance (capsize's method)
FREQ = {
    ' ': 0.1874, 'e': 0.0957, 't': 0.0702, 'a': 0.0621, 'n': 0.0589, 'i': 0.0573, 'o': 0.0565,
    'r': 0.0533, 's': 0.0516, 'h': 0.0396, 'l': 0.0333, 'd': 0.0303, 'c': 0.0244, 'u': 0.0212,
    'm': 0.0189, 'f': 0.0170, 'p': 0.0168, 'g': 0.0152, 'w': 0.0136, 'y': 0.0127, 'b': 0.0118,
    'v': 0.0083, 'k': 0.0059, 'x': 0.0014, 'j': 0.0009, 'q': 0.0008, 'z': 0.0007,
}
FALLBACKS = {
    'text': {
        'local': ['Arial', 'Helvetica Neue', 'Liberation Sans'],
        'file': '/System/Library/Fonts/Supplemental/Arial.ttf',
    },
    'mono': {'local': ['Menlo Regular', 'Menlo-Regular', 'Consolas', 'Liberation Mono'], 'file': '/System/Library/Fonts/Menlo.ttc'},
    'round': {
        'local': ['Arial', 'Helvetica Neue', 'Liberation Sans'],
        'file': '/System/Library/Fonts/Supplemental/Arial.ttf',
    },
}


def interface_characters() -> set[int]:
    chars: set[int] = set()
    for entry in CONTENT:
        path = ROOT / entry
        files = [path] if path.is_file() else sorted(p for p in path.rglob('*') if TEXT.search(p.name))
        for file in files:
            skipped = {'__tests__', '__fixtures__'} & set(file.parts)
            if '.test.' in file.name or file.name in EXCLUDE or skipped:
                continue
            chars.update(ord(c) for c in file.read_text(encoding='utf-8') if ord(c) >= 0x20)
    return chars


def cut(source: TTFont, unicodes: set[int], weights: tuple[int, int]) -> TTFont:
    if weights[0] == weights[1]:
        source = instancer.instantiateVariableFont(source, {'wght': weights[0]})
    options = subset.Options()
    options.layout_features = FEATURES
    options.hinting = False
    options.name_IDs = ['*']
    options.name_languages = ['*']
    options.notdef_outline = True
    options.recalc_bounds = True
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(source)
    source.flavor = 'woff2'
    # head.modified stays the source's, so a rerun writes the same bytes
    source.recalcTimestamp = False
    return source


def to_bytes(font: TTFont) -> bytes:
    buffer = io.BytesIO()
    font.save(buffer, reorderTables=False)
    return buffer.getvalue()


def ranges(codepoints: list[int]) -> str:
    out: list[str] = []
    start = prev = None
    for cp in sorted(codepoints):
        if start is None:
            start = prev = cp
        elif cp == prev + 1:
            prev = cp
        else:
            out.append(span(start, prev))
            start = prev = cp
    if start is not None:
        out.append(span(start, prev))
    return ', '.join(out)


def span(a: int, b: int) -> str:
    return f'U+{a:04X}' if a == b else f'U+{a:04X}-{b:04X}'


def average_advance(font: TTFont) -> float:
    cmap = font.getBestCmap()
    hmtx = font['hmtx']
    total = sum(f * hmtx[cmap[ord(c)]][0] for c, f in FREQ.items())
    return total / sum(FREQ.values()) / font['head'].unitsPerEm


def fallback_face(key: str, face: TTFont) -> str:
    spec = FALLBACKS[key]
    path = spec['file']
    other = TTFont(path, fontNumber=0) if path.endswith('.ttc') else TTFont(path)
    adjust = average_advance(face) / average_advance(other)
    upm = face['head'].unitsPerEm
    os2 = face['OS/2']
    ascent = os2.sTypoAscender / upm / adjust
    descent = -os2.sTypoDescender / upm / adjust
    gap = os2.sTypoLineGap / upm / adjust
    sources = ', '.join(f"local('{name}')" for name in spec['local'])
    family = FACES[key]['family']
    return (
        '@font-face {\n'
        f"  font-family: '{family} Fallback';\n"
        f'  src: {sources};\n'
        f'  size-adjust: {pct(adjust)};\n'
        f'  ascent-override: {pct(ascent)};\n'
        f'  descent-override: {pct(descent)};\n'
        f'  line-gap-override: {pct(gap)};\n'
        '}\n'
    )


def pct(value: float) -> str:
    """A percentage as prettier writes it: two decimals, no trailing zeros."""
    return f'{value * 100:.2f}'.rstrip('0').rstrip('.') + '%'


def wrap_range(unicode_range: str) -> str:
    """The descriptor as prettier writes it: one line when it fits 100 columns, else broken
    after a comma at 100 columns under a four space indent."""
    one = f'  unicode-range: {unicode_range};'
    if len(one) <= 100:
        return one + '\n'
    lines: list[str] = []
    line = ''
    for item in unicode_range.split(', '):
        piece = f'{item},'
        if line and len('    ' + line + ' ' + piece) > 100:
            lines.append('    ' + line)
            line = piece
        else:
            line = piece if not line else f'{line} {piece}'
    lines.append('    ' + line[:-1] + ';')
    return '  unicode-range:\n' + '\n'.join(lines) + '\n'


def face_rule(family: str, file: str, unicode_range: str, weight: str) -> str:
    return (
        '@font-face {\n'
        f"  font-family: '{family}';\n"
        '  font-style: normal;\n'
        f'  font-weight: {weight};\n'
        '  font-display: swap;\n'
        f"  src: url('./{file}') format('woff2');\n"
        + wrap_range(unicode_range)
        + '}\n'
    )


def declared_weight(spec: dict) -> str:
    low, high = spec['weights']
    return spec.get('declared') or (str(low) if low == high else f'{low} {high}')


def kept(key: str) -> tuple[str, list[str], dict]:
    """A face as committed: its fallback rule, its rules and its record."""
    family = FACES[key]['family']
    text = CSS.read_text(encoding='utf-8')
    rules = [f'@font-face {{{body}}}\n' for body in re.findall(r'@font-face \{(.*?)\}\n', text, re.S)]
    mine = [rule for rule in rules if f"font-family: '{family}';" in rule]
    fallback = next(rule for rule in rules if f"font-family: '{family} Fallback';" in rule)
    record = json.loads((OUT / 'katagami.json').read_text(encoding='utf-8'))
    return fallback, mine, record['faces'][key]


def build(src: Path, only: set[str]) -> tuple[dict[str, bytes], str, dict]:
    wanted = interface_characters()
    for a, b in KEEP_BLOCKS:
        wanted.update(range(a, b + 1))
    files: dict[str, bytes] = {}
    rules: list[str] = []
    record: dict = {'source': SOURCE_URL, 'features': FEATURES, 'faces': {}}
    fallbacks: list[str] = []
    for key, spec in FACES.items():
        if key not in only:
            fallback, mine, face = kept(key)
            fallbacks.append(fallback)
            rules.extend(mine)
            record['faces'][key] = face
            continue
        raw = (src / spec['file']).read_bytes()
        source = TTFont(io.BytesIO(raw))
        covered = set(source.getBestCmap())
        core = sorted(CORE & covered)
        ext = sorted((wanted - CORE) & covered)
        fallbacks.append(fallback_face(key, source))
        face_record = {
            'source': spec['file'],
            'weights': list(spec['weights']),
            'sourceBytes': len(raw),
            'sourceSha256': hashlib.sha256(raw).hexdigest(),
            'sourceGlyphs': len(source.getGlyphOrder()),
            'missing': [f'U+{cp:04X}' for cp in sorted(wanted - covered) if cp > 0x7E][:50],
            'files': {},
        }
        for part, codepoints in (('ext', ext), ('core', core)):
            if part not in spec['parts']:
                continue
            font = cut(TTFont(io.BytesIO(raw), recalcTimestamp=False), set(codepoints), spec['weights'])
            data = to_bytes(font)
            name = f'katagami-{key}-{part}.woff2'
            files[name] = data
            drawn = sorted(set(TTFont(io.BytesIO(data)).getBestCmap()) & set(codepoints))
            unicode_range = ranges(drawn)
            rules.append(face_rule(spec['family'], name, unicode_range, declared_weight(spec)))
            face_record['files'][name] = {
                'bytes': len(data),
                'sha256': hashlib.sha256(data).hexdigest(),
                'glyphs': len(TTFont(io.BytesIO(data)).getGlyphOrder()),
                'unicodeRange': unicode_range,
            }
        record['faces'][key] = face_record
    block = (
        '/* written by scripts/fonts/subset-katagami.py, never by hand: the fallbacks first, then each\n'
        '   face with its extended file before its core file */\n'
        + '\n'.join(fallbacks + rules)
    )
    return files, block, record


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--src', type=Path, required=True)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--only', nargs='+', choices=sorted(FACES), default=sorted(FACES))
    args = parser.parse_args()
    files, block, record = build(args.src, set(args.only))
    record_text = json.dumps(record, indent=2) + '\n'
    css = CSS.read_text(encoding='utf-8') if CSS.exists() else ''
    next_css = block
    if args.check:
        stale = [n for n, d in files.items() if not (OUT / n).exists() or (OUT / n).read_bytes() != d]
        if (OUT / 'katagami.json').read_text(encoding='utf-8') != record_text:
            stale.append('katagami.json')
        if next_css != css:
            stale.append('katagami.css')
        for name in stale:
            print(f'stale: {name}', file=sys.stderr)
        return 1 if stale else 0
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (OUT / name).write_bytes(data)
    (OUT / 'katagami.json').write_text(record_text, encoding='utf-8')
    CSS.write_text(next_css, encoding='utf-8')
    for key, face in record['faces'].items():
        print(f"{key}: {face['sourceBytes']} bytes, {face['sourceGlyphs']} glyphs")
        for name, info in face['files'].items():
            print(f"  {name}: {info['bytes']} bytes, {info['glyphs']} glyphs")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
