import { ChapterBox } from './ChapterBox';
import { STORY } from './copy';
import { roomAttributes } from './rooms';
import { SECTION_ROOMS } from './theme-shots';

/** The room of each chapter's slide; one that is not named follows the editor in it. */
const ROOMS = {
  agents: { ...roomAttributes(SECTION_ROOMS.light), 'data-room-keep': '' },
  features: roomAttributes(SECTION_ROOMS.northwind),
  together: roomAttributes(SECTION_ROOMS.northwind),
  present: { ...roomAttributes(SECTION_ROOMS.northwind), 'data-room-lights': 'down' },
} as const;

/**
 * The chapters after the hero: one section each, its heading and a sentence with a live editor
 * that plays the chapter in the hero's deck (ChapterBox.tsx, try/story.ts): agents editing beside
 * you, the features, editing together, the slideshow. The four are laid out differently
 * (site.css, `data-chapter`). As a section reaches the middle of the window the page takes the
 * room of its slide (rooms.ts), and for the slideshow the lights go down. The text is static HTML,
 * and each editor loads as its section nears the window.
 */
export function Chapters() {
  return (
    <>
      {STORY.chapters.map((chapter, i) => (
        <section
          key={chapter.id}
          className="site-chapter site-wrap"
          data-chapter={chapter.id}
          aria-labelledby={`site-chapter-${chapter.id}`}
          {...ROOMS[chapter.id]}
        >
          <header className="site-chapter-head">
            <h2 id={`site-chapter-${chapter.id}`} className="t-title">
              {chapter.heading}
            </h2>
            <p className="t-lead">{chapter.lead}</p>
          </header>
          <figure className="site-fig">
            <ChapterBox chapter={i + 1} title={STORY.frameTitle(chapter.heading)} />
          </figure>
        </section>
      ))}
    </>
  );
}
