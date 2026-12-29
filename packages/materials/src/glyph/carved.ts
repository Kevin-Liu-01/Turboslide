// Carved writing (`glyph:carved-writing`): the word for language or writing in nine scripts, a wall
// of thirty-six writing systems and a clay tablet, cut in relief and lit from one side. The map is
// a picture under `packages/materials/carvings/`: red and green hold the surface normal and blue
// the depth of the cut, except the tablet, whose red channel is its photographed tone. The light
// circles slowly and every tone goes through an 8 by 8 Bayer screen in two colours. The maps come
// from the General Translation brand deck (Prototemplate `deck/relief`). Browser safe.
import type { MaterialUniformValue } from '@turboslide/schema/blocks/material';

export type Carving = {
  /** The file under `carvings/` without its extension, and the option the recipe records. */
  name: string;
  value: number;
  /** A photographed tablet, not a cut word. */
  clay?: true;
  /** Centre x and y of the pool of light, in sheet heights from the middle, and its falloff. */
  pool: readonly [number, number, number];
  /** Where the cut fades out for a heading: x and y starts, x and y ends, in fractions of the box. */
  clear?: readonly [number, number, number, number];
};

export const CARVINGS: ReadonlyArray<Carving> = [
  { name: 'sumerian', value: 0, pool: [0.3, -0.08, 2.2] },
  { name: 'egyptian', value: 1, pool: [0.36, -0.02, 2.2] },
  { name: 'chinese', value: 2, pool: [0.32, 0, 2] },
  { name: 'hindi', value: 3, pool: [0.2, -0.1, 1.6] },
  { name: 'arabic', value: 4, pool: [0.25, -0.05, 1.8] },
  { name: 'korean', value: 5, pool: [0.36, 0, 2] },
  { name: 'thai', value: 6, pool: [0.2, -0.1, 1.6] },
  { name: 'hebrew', value: 7, pool: [0.2, -0.1, 1.6] },
  { name: 'japanese', value: 8, pool: [0, -0.1, 1.2] },
  { name: 'wall', value: 9, pool: [0, -0.14, 0.75], clear: [1.1, 0.66, 1.2, 0.755] },
  { name: 'tablet', value: 10, clay: true, pool: [0, 0, 1] },
];

/** The nine carved words: every carving but the wall and the tablet. */
export const CARVED_WORDS = CARVINGS.filter(({ name }) => name !== 'wall' && name !== 'tablet');

export function carvingOf(value: MaterialUniformValue | undefined): Carving {
  const found = CARVINGS.find((carving) => carving.value === value || carving.name === value);
  const first = CARVINGS[0];
  if (first === undefined) throw new Error('no carvings');
  return found ?? first;
}

/** One literal address per map: Turbopack resolves a computed one to the first file in the folder. */
const CARVING_URLS: Readonly<Record<string, URL>> = {
  sumerian: new URL('../../carvings/sumerian.webp', import.meta.url),
  egyptian: new URL('../../carvings/egyptian.webp', import.meta.url),
  chinese: new URL('../../carvings/chinese.webp', import.meta.url),
  hindi: new URL('../../carvings/hindi.webp', import.meta.url),
  arabic: new URL('../../carvings/arabic.webp', import.meta.url),
  korean: new URL('../../carvings/korean.webp', import.meta.url),
  thai: new URL('../../carvings/thai.webp', import.meta.url),
  hebrew: new URL('../../carvings/hebrew.webp', import.meta.url),
  japanese: new URL('../../carvings/japanese.webp', import.meta.url),
  wall: new URL('../../carvings/wall.webp', import.meta.url),
  tablet: new URL('../../carvings/tablet.webp', import.meta.url),
};

/** The map's URL in a page. */
export function carvingUrl(name: string): string {
  const url = CARVING_URLS[name];
  if (url === undefined) throw new Error(`no carving ${name}`);
  return url.href;
}

/** The program's own uniforms for a carving, by GLSL name. */
export function carvingUniforms(carving: Carving): Record<string, readonly number[]> {
  return {
    u_pool: carving.pool,
    u_clear: carving.clear ?? [0, 0, 0, 0],
    u_clay: [carving.clay === true ? 1 : 0],
  };
}
