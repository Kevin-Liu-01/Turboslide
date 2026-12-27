# Wash

The design of every Turboslide surface. Kevin picked it on 2026-12-24 from three working prototypes
(`docs/redesign/prototypes`): "wash is the best and stack is nice to have as a page. make sure all
features are parity and are kept from original, and maximum customizability". It replaces the ruled
black and white chrome whole. It governs the interface. What a slide draws, its themes, its renders
and its exports are not part of it and did not change.

## 1. The idea

The interface has no colour of its own. It takes one hue and one chroma from the slide on screen,
and every surface is a tone of them. Open a red deck and the room is red; move to a blue slide and
the room turns blue. The slide is the brightest thing in the window and the only thing with a
picture on it. Nothing is outlined: a thing is visible because its tone differs from the tone it
stands on.

## 2. Colour

`packages/theme/src/palette.ts` is the source and `scripts/build-colors.ts` writes it into
`packages/chrome/src/tokens.css`. A tone is a lightness and a share of the room's chroma.

| Token                                                 | What it is                                                           |
| ----------------------------------------------------- | -------------------------------------------------------------------- |
| `--ts-room-h`, `--ts-room-c`                          | the room: a hue and a chroma from 0 to 0.2, computed in `tokens.css` |
| `--ts-room-slide-h`, `--ts-room-slide-c`              | the slide's pair, which `room.ts` writes                             |
| `--ts-room-own-h`, `--ts-room-k`                      | Customize's hue and strength, which win over the slide's             |
| `--pt-ground`                                         | the window behind the work                                           |
| `--pt-ground-deep`                                    | the room at full strength: the deck list and the site                |
| `--pt-ground-show`                                    | the room with the lights down: the slideshow and the presenter       |
| `--pt-paper`                                          | a solid surface: a menu, a panel, a dialog, the slide strip          |
| `--pt-tone`, `-2`, `-3`                               | what a control stands on: at rest, under the pointer, open or chosen |
| `--pt-ink`, `--pt-ink-2`, `--pt-dim`, `--pt-disabled` | text, quieter text, secondary text, off                              |
| `--pt-on-ink`                                         | text on an ink fill                                                  |
| `--pt-accent`, `--pt-accent-fill`                     | the room as text and as a fill                                       |
| `--pt-select`                                         | the selection on the slide, with a white halo                        |

The room comes from the slide's background when it has a colour, else from the deck's theme. A
plain black and white deck takes one of twelve hues by its id, so two plain decks do not look the
same. Customize can fix the room to one hue or to grey; under grey the chosen thing keeps the
default blue. A list of decks gives each card its own room with `data-room`, and the page takes the
room of the cover in the middle. Contrast holds for every hue: `colors.test.ts` measures every
text and control pair in rooms all round the circle at four strengths, in light and dark. Text is
at least 4.5:1, a glyph and a boundary that carries meaning 3:1.

A menu, a dialog and a toast float over slides that may be white, so they carry one soft shadow in
the room's hue, `--pt-lift`. The tooltip is ink, which reads over any ground, and has none. Nothing
else has a shadow. There are no borders and no divider lines. Groups are separated by space.
`prefers-contrast: more` and forced colours bring an outline back to every field and surface.

Lint holds this: `css/no-line` fails on a border or a rule in any stylesheet of the interface, and
`turboslide lint --chrome` reads the drawn page.

## 3. Type, space and corners

The interface is Katagami Round at weight 500. Size and place make the hierarchy, not weight.
Katagami Text sets long reading in the docs and Katagami Mono sets code. Sizes are 12.5, 14, 16,
20, 28 and the page heads; Customize scales all of them.

A control is 40 px tall, 32 px in Compact. A phone and a tablet always get 40. Padding inside a
surface is 12 or 20, and the gap between surfaces is 12.

Corners: chip 10, control 16, plate 24, window 28. A button is a pill: half its own height. A field
or a dropdown takes 16. A box inside a rounded box takes that box's corner less its inset.
`--ts-round` multiplies the ladder. The slide on the stage has a 12 px corner while editing and none
in the slideshow or in an export.

Scrollbars are not drawn. A list that scrolls fades at the edge that has more.

## 4. Icons

The theme sprite's Heroicons, solid, at 20 px in controls and 18 px in menus. A key that shows only
an icon has a name, a tooltip and its shortcut.

## 5. Motion

| Token           | Value                                | Used for                                  |
| --------------- | ------------------------------------ | ----------------------------------------- |
| `--pt-ease`     | cubic-bezier(0.2, 0.9, 0.25, 1)      | fades and tints                           |
| `--pt-spring`   | critically damped, 340 ms            | a thing that travels: slide, panel, plate |
| `--pt-bounce`   | damping 0.78, passes its size by 2 % | a thing that arrives: menu, dialog, toast |
| `--pt-dur-in`   | 260 ms                               | arrivals                                  |
| `--pt-dur-out`  | 110 ms, never sprung                 | exits                                     |
| `--pt-dur-tint` | 130 ms                               | hover                                     |
| `--pt-dur-room` | 420 ms                               | the room changing hue                     |
| `--pt-press`    | scale 0.94, set in the press's frame | every control                             |

Rules:

1. Input is never held. A control answers in the frame of the press, a surface takes the pointer
   from its first frame, and an exit stops taking the pointer at once.
2. A motion starts from the value on screen, so a second press bends it.
3. Only transform, opacity, clip-path and colour move.
4. A plate grows from the control that opened it.
5. What is the same thing on two screens is shared between them: the deck's cover on the deck list
   is the slide on the stage and the slide in the slideshow, and the room's colour crosses with it.
   The router does not wait for it.
6. Reduced motion, from the system or from Customize, sets every duration and distance to 0. The
   room still changes colour, at once.
7. No slide advances by itself.

## 6. Layout

**Editor.** One band across the top: the mark, the name, the menus on the left; the tools in the
middle; people, comments, Share and Slideshow on the right. Below it the slide strip, 174 px wide,
the stage and the inspector stand on the room with 12 px between them. The inspector is open on a
wide window. It shows the selection's options, and the slide's when nothing is selected. What the
selection offers is a second pill over the stage; under 1200 px the two are one. On a tablet the
inspector opens over the stage. On a phone the slide is in the middle until a panel opens, the tools
sit at the bottom under the thumb, the strip is a row above them, and the inspector is a sheet.

**Menus.** All of them live in one panel behind one key, with the menu names down the left and the
open menu beside them. Alt and the access keys open it. Customize puts them back in a row.

**Deck list.** Covers, the default, puts one deck in the middle at full size with its neighbours
beside it and every deck in the dock below; the room is the middle deck's. Grid and list stay.
Stack, at `/decks/stack`, shows the decks as piles that fan out their slides.

**Viewer, slideshow, presenter.** The viewer is the same band, strip and stage without the editing
tools, and the deck's name is the band's one line. The slideshow is the slide on the dark room with
one floating bar that hides when the pointer rests. The presenter stands on the same dark room: the
slide, the next one, the notes and the clock.

**Home, docs, sign-in.** The room at full strength, the product's own slides as the pictures, the
same controls.

## 7. Components and their states

| Component        | Rest                    | Hover         | Press      | Open or chosen            | Off              |
| ---------------- | ----------------------- | ------------- | ---------- | ------------------------- | ---------------- |
| Quiet button     | no ground               | `--pt-tone`   | scale 0.94 | `--pt-tone-3`             | `--pt-disabled`  |
| Button           | `--pt-tone`             | `--pt-tone-2` | scale 0.94 | `--pt-tone-3`             | `--pt-disabled`  |
| Primary button   | ink fill                | 88 % ink      | scale 0.94 | same                      | `--pt-disabled`  |
| Field, dropdown  | `--pt-tone`             | `--pt-tone-2` | none       | `--pt-tone-2`, focus ring | `--pt-disabled`  |
| Switcher         | track `--pt-tone`       | `--pt-tone`   | none       | ink thumb that slides     | `--pt-disabled`  |
| Menu row         | no ground               | `--pt-tone-2` | scale 0.98 | `--pt-tone-2`             | `--pt-disabled`  |
| Slide in a strip | the slide               | `--pt-tone`   | scale 0.98 | accent plate behind it    | 45 % when hidden |
| Toast            | ink fill, action inside | action tone   | scale 0.94 | leaves on its own         | none             |

Keyboard focus is a 2 px ink ring on the control's own edge, so no scroller cuts it. A control filled
with ink draws it 2 px outside, or in the text colour when it is part of a pill. It shows for the
keyboard only.

Empty states are one large thing to press. Loading keeps the final layout and shows still tones; it
does not pulse. An error says what happened and gives the one action that fixes it.

## 8. Customize

View > Customize, and the same panel from the deck list. The look is kept in this browser under
`ts-look` and applied before the first paint. Tooltips and motion stay where they were, under
`ts-editor-settings`.

| Setting    | Choices                                       |
| ---------- | --------------------------------------------- |
| Colour     | the slide's, one hue, grey; and how strong    |
| Appearance | light, dark, the system's, the deck's own     |
| Corners    | round, soft, square                           |
| Size       | comfortable, compact                          |
| Text       | small, normal, large                          |
| Menus      | one key, a row                                |
| Tools      | top, bottom; which ones show, and their order |
| Slides     | left, right, bottom                           |
| Inspector  | right, left; always open, or when asked       |
| Last edit  | the clock, or the clock and the time          |
| Notes      | in the inspector, under the slide             |
| Motion     | full, reduced                                 |
| Tooltips   | on, off                                       |

## 9. Parity

Nothing is dropped. What existed is counted by machine:

1. Every `data-control` name on production before the change is on the page after it.
2. Every item of the menu model, every shortcut and every action keeps its id and its result.
3. The core matrix (`docs/gslides-parity/focus/core-matrix.json`) passes as it did on main.
4. The agent surfaces are byte identical: `/openapi.json`, `/llms.txt`, `/api/agent`, `/mcp` and
   `window.turboslide`.
