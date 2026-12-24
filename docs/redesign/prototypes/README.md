# Three directions for the redesign

Round one, 2026-12-24. Each page is a working prototype over the same seven sample decks: the deck
list, the editor and the slideshow, with real selecting, typing, dragging, resizing, undo, slide
reorder and search. Rebuild the pages with `python3 src/build.py`; `node src/drive.mjs <name>`
drives one with real pointer and keys, and `node src/check.mjs <name>` shoots it.

| | Stack | Wash | One bar |
| --- | --- | --- | --- |
| Idea | A deck is a pile of sheets. Each slide exists once and moves between pile, strip, stage and show | The room takes the colour of the deck you are in | One black object holds every control and changes shape |
| Depth | Soft shadow on a cool grey table | Tones of one hue, no shadow | Contrast alone, square slides |
| Type | Katagami Text | Katagami Round, large radii | Katagami Text at display size, words instead of icons |
| Deck list | Piles that fan under the pointer | One deck at a time, side by side | Names in large type with one cover |
| Editor | Strip left, tools below, controls beside the selection | Strip left, tools above, controls always at the right, slides scroll | The slide fills the window |
| Slide change | The sheet is thrown and the next one is under it | The next slide scrolls up | A wipe cut at the mark's 12 degrees |

Kept in all three: one click selects and a second click types; a slide advances only on a click or
a key.
