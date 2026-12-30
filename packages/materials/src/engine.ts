// The shader engines (PLAN wave 3.1; docs/archive/rounds/FEATURES.md 5.2 item 2): one interface over
// two paths. `paper` is Paper Shaders' ShaderMount (mount.ts, unchanged); `glyph` is Glyphfield's
// own engine, a WebGL2 program per material or the glyph field on Canvas 2D (glyph/renderer.ts).
// A live mount of either is a MaterialHandle (mount.ts): recipe values in, `setFrame` to any
// moment, a speed, the canvas, `reachSize` for a capture and `setPixelBudget` for the show's
// adaptive quality. This module holds the glyph path: the pure conversion of a recipe into a frame
// (the client mount and the hosted capture share it) and the browser mount. A material's frame is
// a function of its uniforms and its time alone, so the still at the anchor is the same picture in
// the editor, in the show and in every export.
import type { MaterialUniformValue, MaterialUniforms } from '@turboslide/schema/blocks/material';

import type { GlyphEntry, ShaderEngineName } from './catalog.ts';
import type { Carving } from './glyph/carved.ts';
import { CARVED_WORDS, carvingOf, carvingUniforms, carvingUrl } from './glyph/carved.ts';
import { hexToSrgb, shaderColor } from './glyph/color.ts';
import type { GlyphColor, GlyphFrame, GlyphProgramSpec, GlyphRenderer } from './glyph/renderer.ts';
import { createGlyphRenderer } from './glyph/renderer.ts';
import { GLYPH_VERTEX_SOURCE, glyphFragmentSource } from './glyph/shaders.ts';
import { isColorString } from './recipe.ts';

/** What every engine's live mount answers (mount.ts builds the MaterialHandle over it). */
export type ShaderEngine = {
  name: ShaderEngineName;
  /** Recipe values (`u_*` names, hex colours), merged over the mount's and drawn at the current frame. */
  setUniforms: (uniforms: MaterialUniforms) => void;
  setFrame: (ms: number) => void;
  /** 0 holds the frame; above 0 the engine's own loop plays. */
  setSpeed: (speed: number) => void;
  frame: () => number;
  canvas: () => HTMLCanvasElement;
  /** Resolves once the canvas is exactly `width` by `height` pixels (the capture's frame size). */
  reachSize: (width: number, height: number) => Promise<void>;
  /** The most pixels the canvas may hold (the show's adaptive quality halves it). */
  setPixelBudget: (maxPixelCount: number) => void;
  dispose: () => void;
};

/** The fonts the glyph field draws with: Inter, the one typeface. */
const GLYPH_FIELD_FONT = 'Inter, InterVariable, system-ui, sans-serif';

/** The face the glyph field waits for before a capture (`document.fonts.load`). */
export const GLYPH_FIELD_FONT_LOAD = '500 32px Inter';

/** The letters the glyph field's grid cycles through. */
const GLYPH_FIELD_GLYPHS = 'GLYPHFIELD';

/** The program a glyph entry compiles: its GLSL on WebGL2, or the glyph field on Canvas 2D. */
export function glyphProgramSpec(entry: GlyphEntry): GlyphProgramSpec {
  if (entry.shader === 'glyph-field')
    return { kind: 'canvas2d', glyphs: GLYPH_FIELD_GLYPHS, font: GLYPH_FIELD_FONT };
  return {
    kind: 'webgl2',
    vertex: GLYPH_VERTEX_SOURCE,
    fragment: glyphFragmentSource(entry.shader),
  };
}

/** The carving a recipe shows, whose map the program reads; undefined for a program that reads none. */
export function glyphMapOf(entry: GlyphEntry, uniforms: MaterialUniforms): string | undefined {
  return wordOf(entry, uniforms)?.name;
}

/** Carved writing always shows a carving; the flow and the smoke run behind one when the recipe names it. */
function wordOf(entry: GlyphEntry, uniforms: MaterialUniforms): Carving | undefined {
  if (entry.shader === 'carved-writing') return carvingOf(uniforms.u_word);
  if (entry.shader !== 'doubled-flow' && entry.shader !== 'parted-smoke') return undefined;
  return CARVED_WORDS.find(
    ({ name, value }) => uniforms.u_word === name || uniforms.u_word === value,
  );
}

/** The dots across a sheet, each two pixels of its 1600. */
const DOTS_ACROSS = 800;

/** Whether a program prints nothing but dots, so one canvas pixel per dot holds its whole picture. */
function printsDots(entry: GlyphEntry): boolean {
  return ['carved-writing', 'doubled-flow', 'metal-diamond'].includes(entry.shader);
}

/** The dots across a box as wide as this on screen: two CSS pixels each, or a sheet's dots shrunk with it in a thumbnail. */
function dotsShown(cssWidth: number): number {
  return cssWidth < DOTS_ACROSS ? DOTS_ACROSS : cssWidth / 2;
}

/** The uniforms only one program reads, by GLSL name. */
function ownUniforms(
  entry: GlyphEntry,
  uniforms: MaterialUniforms,
  value: (name: string, fallback: number) => number,
  dot: number,
): GlyphFrame['own'] {
  const u_cell = [dot];
  if (entry.shader === 'carved-writing')
    return { ...carvingUniforms(carvingOf(uniforms.u_word)), u_cell };
  const u_open = [
    value('u_openX', 0),
    value('u_openY', 0),
    value('u_openWidth', 0),
    value('u_openHeight', 300),
  ];
  const u_place = [value('u_centerX', 800), value('u_centerY', 450), value('u_width', 700)];
  const u_pool = wordOf(entry, uniforms)?.pool ?? [0, 0, 0];
  if (entry.shader === 'doubled-flow') return { u_open, u_pool, u_cell };
  if (entry.shader === 'metal-diamond') return { u_place, u_cell };
  if (entry.shader === 'parted-smoke')
    return {
      u_open,
      u_pool,
      u_cell,
      u_place,
      u_smoke: [
        value('u_innerBend', 0.8),
        value('u_outerBend', 0.6),
        value('u_innerGlow', 1),
        value('u_outerGlow', 0.55),
      ],
      u_layers: [value('u_layers', 2)],
    };
  return undefined;
}

function colorOf(value: MaterialUniformValue | undefined, fallback: string): GlyphColor {
  const hex =
    typeof value === 'string' && isColorString(value) && value.startsWith('#') ? value : fallback;
  const { linear, lab } = shaderColor(hex);
  return { srgb: hexToSrgb(hex), linear, lab };
}

function numberOf(value: MaterialUniformValue | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * The frame a glyph program draws for resolved recipe uniforms at `ms` (the recipe's clock, Paper's
 * unit): every control from the record or the entry's default, the colours in the three forms, and
 * the program's time in seconds at the entry's tuned rate. `dot` is a dither dot in canvas pixels.
 */
export function glyphFrameOf(
  entry: GlyphEntry,
  uniforms: MaterialUniforms,
  width: number,
  height: number,
  ms: number,
  dot = Math.max(1, Math.round(width / DOTS_ACROSS)),
): GlyphFrame {
  const defaults = new Map(entry.uniforms.map((spec) => [spec.name, spec.default]));
  const value = (name: string, fallback: number) =>
    numberOf(uniforms[name], numberOf(defaults.get(name), fallback));
  const colour = (name: string, fallback: string) => {
    const own = defaults.get(name);
    return colorOf(uniforms[name], typeof own === 'string' ? own : fallback);
  };
  return {
    width,
    height,
    time: (Math.max(0, ms) / 1000) * entry.timeScale,
    strength: value('u_strength', 0.3),
    detail: value('u_detail', 3.2),
    frequency: value('u_frequency', 5.5),
    amplitude: value('u_amplitude', 3.2),
    density: value('u_density', 0.8),
    brightness: value('u_brightness', 0.8),
    grain: value('u_grain', 32),
    rotation: value('u_rotation', 0),
    scale: value('u_scale', 1),
    colors: [
      colour('u_colorA', '#070707'),
      colour('u_colorB', '#8a8f98'),
      colour('u_colorC', '#f2f2f0'),
    ],
    own: ownUniforms(entry, uniforms, value, dot),
  };
}

/** The slide's paper and its ink or accent over the recipe's colours, for a recipe that follows the appearance. */
function appearanceColors(
  style: CSSStyleDeclaration,
  uniforms: MaterialUniforms,
): MaterialUniforms {
  const on = (name: string) => uniforms[name] === 1 || uniforms[name] === 'true';
  if (!on('u_followTheme')) return uniforms;
  const paper = style.getPropertyValue('--paper').trim();
  const ink = style.getPropertyValue(on('u_followAccent') ? '--accent' : '--ink').trim();
  if (!isColorString(paper) || !isColorString(ink)) return uniforms;
  return { ...uniforms, u_colorA: paper, u_colorC: ink };
}

type GlyphMountOptions = {
  speed: number;
  frame: number;
  minPixelRatio: number;
  maxPixelCount: number;
  preserveDrawingBuffer: boolean;
};

/**
 * Mounts a glyph entry on a host: a canvas prepended and laid over the host's box the way Paper
 * lays its own, sized by a ResizeObserver to the box times max(dpr, minPixelRatio) under the pixel
 * cap, and drawn on every change. Speed above 0 plays on the engine's own animation frames; the
 * editor's pacer runs it at 0 and moves `setFrame` itself. Throws when the context is missing or
 * the program does not compile. Browser only.
 */
export function mountGlyph(
  host: HTMLElement,
  entry: GlyphEntry,
  uniforms: MaterialUniforms,
  options: GlyphMountOptions,
): ShaderEngine {
  const doc = host.ownerDocument;
  const view = doc.defaultView ?? window;
  const canvas = doc.createElement('canvas');
  Object.assign(canvas.style, {
    display: 'block',
    position: 'absolute',
    inset: '0',
    zIndex: '-1',
    width: '100%',
    height: '100%',
    borderRadius: 'inherit',
  });
  if (view.getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.prepend(canvas);
  const program = glyphProgramSpec(entry);
  let renderer: GlyphRenderer;
  try {
    renderer = createGlyphRenderer(canvas, program, options.preserveDrawingBuffer);
  } catch (error) {
    canvas.remove();
    throw error;
  }
  let values: MaterialUniforms = { ...uniforms };
  let frame = options.frame;
  let speed = options.speed;
  let budget = options.maxPixelCount;
  let box = { width: 0, height: 0 };
  let target: { width: number; height: number } | null = null;
  let loopId = 0;
  let last: number | null = null;
  let disposed = false;
  let mapName = glyphMapOf(entry, values);
  let mapReady = mapName === undefined;
  if (printsDots(entry)) canvas.style.imageRendering = 'pixelated';

  const pixels = () => {
    if (target !== null) return target;
    if (printsDots(entry)) {
      /* one canvas pixel per dot of the screen, at the size the box has on this display */
      const shown = host.getBoundingClientRect();
      const across = shown.width * (view.devicePixelRatio || 1);
      const dot = Math.max(1, Math.round(across / dotsShown(shown.width)));
      const width = Math.max(1, Math.round(across / dot));
      return { width, height: Math.max(1, Math.round((width * box.height) / box.width)) };
    }
    const ratio = Math.max(view.devicePixelRatio || 1, options.minPixelRatio);
    let width = Math.max(1, Math.round(box.width * ratio));
    let height = Math.max(1, Math.round(box.height * ratio));
    const headroom = Math.min(1, Math.sqrt(budget / (width * height)));
    width = Math.max(1, Math.round(width * headroom));
    height = Math.max(1, Math.round(height * headroom));
    return { width, height };
  };
  const draw = () => {
    if (disposed || box.width === 0 || !mapReady) return;
    const size = pixels();
    const colored = appearanceColors(view.getComputedStyle(host), values);
    const across = target === null ? dotsShown(host.getBoundingClientRect().width) : DOTS_ACROSS;
    const dot = Math.max(1, Math.round(size.width / across));
    renderer.draw(glyphFrameOf(entry, colored, size.width, size.height, frame, dot));
  };
  /* the still under the canvas shows until the map is here */
  const loadMap = async (): Promise<void> => {
    const name = mapName;
    if (name === undefined) return;
    canvas.style.visibility = mapReady ? '' : 'hidden';
    await renderer.loadMap(carvingUrl(name));
    if (disposed || name !== mapName) return;
    mapReady = true;
    canvas.style.visibility = '';
    draw();
  };
  let mapLoad = loadMap();
  /* a failed map keeps the still, as a failed mount does; a capture awaits it and reports it */
  mapLoad.catch(() => undefined);
  const tick = (time: number) => {
    loopId = 0;
    if (disposed || speed === 0) return;
    if (last !== null && !doc.hidden) frame += (time - last) * speed;
    last = time;
    draw();
    loopId = view.requestAnimationFrame(tick);
  };
  const play = () => {
    if (speed === 0) {
      if (loopId !== 0) view.cancelAnimationFrame(loopId);
      loopId = 0;
      last = null;
    } else if (loopId === 0) {
      loopId = view.requestAnimationFrame(tick);
    }
  };
  const observer = new view.ResizeObserver(([item]) => {
    const size = item?.borderBoxSize[0];
    box = size
      ? { width: size.inlineSize, height: size.blockSize }
      : { width: host.clientWidth, height: host.clientHeight };
    draw();
  });
  observer.observe(host);
  /* the glyph field draws in Inter: once the face is loaded, the frame is drawn again in it */
  const fontReady: Promise<unknown> =
    program.kind === 'canvas2d' && doc.fonts !== undefined
      ? doc.fonts.load(GLYPH_FIELD_FONT_LOAD).then(draw, () => undefined)
      : Promise.resolve();
  play();

  return {
    name: 'glyph',
    setUniforms: (next) => {
      values = { ...values, ...next };
      const name = glyphMapOf(entry, values);
      if (name !== mapName) {
        mapName = name;
        mapLoad = loadMap();
        mapLoad.catch(() => undefined);
      }
      draw();
    },
    setFrame: (ms) => {
      frame = ms;
      draw();
    },
    setSpeed: (next) => {
      speed = next;
      play();
    },
    frame: () => frame,
    canvas: () => canvas,
    reachSize: async (width, height) => {
      target = { width, height };
      await fontReady;
      await mapLoad;
      for (let i = 0; i < 240 && box.width === 0; i += 1)
        await new Promise((resolve) => view.requestAnimationFrame(resolve));
      draw();
    },
    setPixelBudget: (next) => {
      budget = next;
      draw();
    },
    dispose: () => {
      disposed = true;
      if (loopId !== 0) view.cancelAnimationFrame(loopId);
      observer.disconnect();
      renderer.dispose();
      canvas.remove();
    },
  };
}
