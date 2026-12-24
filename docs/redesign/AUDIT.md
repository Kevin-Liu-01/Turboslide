# What makes the current interface feel old

Read on production (`cf6960992`) on 2026-12-24 at 1440, 730 and 390 px, in light and dark. The
shots are in `~/k7-rescue/turboslide-redesign/old/`.

1. Everything is a ruled box. The slide has a double keyline, the thumbnail a 2 px black frame,
   Share a border, the search field a border, the filter a border. A person sees frames before
   slides.
2. Four rows of chrome sit above the slide: title, menus, tools, and the stage's own margin. They
   take 112 px, and most of the tools in them do nothing until something is selected.
3. The slide is not the hero. On a new presentation a white rectangle sits in a grey rectangle
   beside a white column that is empty below one thumbnail.
4. The chrome is one grey size of type. Menus, tools, notes and names are all 13 px at the same
   weight, so nothing leads.
5. Two accents compete. Present is vermilion in the viewer and black in the editor; selection is
   blue; the plus on `/decks` is vermilion.
6. The texture behind `/decks` prints API requests. It is build detail, and it lowers the contrast
   of the three cards on top of it.
7. `/decks` stops at 170 px. The rest of a 900 px window is empty, and the first thing a new
   visitor sees is a form field.
8. At 390 px the editor is a small slide, a thumbnail and 400 px of nothing, with a menu key at
   the bottom that opens a desktop menu.
9. Each screen is a separate page. The card on `/decks`, the slide in the editor and the slide in
   the slideshow are the same thing, and nothing on screen shows that.
10. The viewer has its own look: a tick ruler, mono counters, a double-framed thumbnail and an icon
    row that matches neither the editor nor the presenter view.
11. The presenter view is a form: labelled boxes, a native-looking select, a tab with one tab.
12. The docs number their headings, label a figure "FIGURE 1" and set small capitals over lists.

What to keep: the mark, the Katagami faces, the speed (no route waits, layout shift is 0), the two
click text editing, and no slide that advances by itself.
