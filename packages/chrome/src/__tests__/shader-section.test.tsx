// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SHADER_CONTROLS } from '@turboslide/materials/controls';
import type { Asset } from '@turboslide/schema/assets';
import type { PictureBlock } from '@turboslide/schema/blocks';
import type { MaterialBlock } from '@turboslide/schema/blocks/material';
import { WORKED_DECK } from '@turboslide/schema/fixtures';
import type { Deck } from '@turboslide/schema/deck';
import { stampLivePreference } from '@turboslide/viewer/live-plan';

import type { EditorDispatch } from '../dispatch';
import type { SectionWrite } from '../inspector/fields';
import { SHADER_WORDS, ShaderSection, isShaderGround } from '../inspector/shader';
import { hideTooltip } from '../Tooltip';

// The Shader section (docs/archive/rounds/FEATURES.md 5.3, 7.2, 7.3): the groups in order, the ten slider
// sentences in the tooltips, the preset tiles in sentence case with the current one pressed, the
// kit's six swatches, one `slide.update` per release carrying the controls and the resolved
// uniforms, a preset change clearing both, and a parked control not drawn while the switch is
// off and drawn with it on (the B5 surface of parked-controls.test.ts's todo).

/* the live mount's preview seam (viewer MaterialMount.tsx): a preset pick pushes the preset's
   uniforms to the block's live handle before the write, so the canvas changes at once */
const previewed = vi.fn<(blockId: string, uniforms: Record<string, unknown>) => boolean>(
  () => true,
);
vi.mock('@turboslide/viewer/MaterialMount', async () => {
  const actual = await vi.importActual<typeof import('@turboslide/viewer/MaterialMount')>(
    '@turboslide/viewer/MaterialMount',
  );
  return {
    ...actual,
    previewShaderUniforms: (blockId: string, uniforms: Record<string, unknown>) =>
      previewed(blockId, uniforms),
    previewShaderFrame: (blockId: string, ms: number) => framed(blockId, ms),
    previewShaderSpeed: (blockId: string, speed: number) => sped(blockId, speed),
    liveShaderFrame: () => liveMs,
  };
});
/* the Still group's seams (the shader design 2.2): the frame and speed of the live mount, its clock */
const framed = vi.fn<(blockId: string, ms: number) => boolean>(() => true);
const sped = vi.fn<(blockId: string, speed: number) => boolean>(() => true);
let liveMs: number | null = 7251.4;

vi.mock('../parked-controls', async () => {
  const actual = await vi.importActual<typeof import('../parked-controls')>('../parked-controls');
  return {
    ...actual,
    PARKED_CONTROLS: new Set<string>(['formatOptions.shader.grain']),
    isParked: (id: string, settings: import('../parked-controls').ParkedSettings | undefined) =>
      actual.isParkedIn(id, new Set(['formatOptions.shader.grain']), settings),
  };
});

afterEach(() => {
  hideTooltip();
  cleanup();
});

const block: MaterialBlock = {
  id: 'shader',
  type: 'material',
  materialId: 'paper:liquid-metal',
  preset: 'diamond',
  pos: { x: 100, y: 400, w: 480, h: 272 },
  alt: 'The liquid metal shader',
};

const deck = WORKED_DECK as Deck;

function writeOf(dispatch: EditorDispatch): SectionWrite {
  return { slideId: 'free', revision: 12, dispatch, busy: false, report: () => undefined };
}

describe('the Shader section', () => {
  it('draws the groups in order with the ten sentences, the tiles and the swatches, and no id', () => {
    const dispatch = vi.fn<EditorDispatch>(async () => ({}));
    const { container } = render(
      <ShaderSection block={block} deck={deck} write={writeOf(dispatch)} settings={{}} />,
    );
    const titles = [...container.querySelectorAll('.ts-shader-group-title')].map((el) =>
      el.textContent?.trim(),
    );
    expect(titles).toEqual([
      SHADER_WORDS.preset,
      SHADER_WORDS.colors,
      SHADER_WORDS.form,
      SHADER_WORDS.light,
      SHADER_WORDS.orientation,
      SHADER_WORDS.motion,
      SHADER_WORDS.still,
      SHADER_WORDS.dither,
      SHADER_WORDS.advanced,
    ]);
    for (const spec of SHADER_CONTROLS) {
      if (spec.name === 'grain') continue;
      const range = container.querySelector<HTMLInputElement>(
        `[data-control="formatOptions.shader.${spec.name}.slider"]`,
      );
      expect(range, spec.name).not.toBeNull();
      expect(range?.getAttribute('data-tip')).toBe(spec.label);
      const label = range?.previousElementSibling;
      expect(label?.getAttribute('data-tip-doc') ?? label?.getAttribute('data-tip')).toBeTruthy();
    }
    // the tiles are the entry's presets in sentence case, the current one pressed
    const tiles = [...container.querySelectorAll<HTMLButtonElement>('.ts-shader-tile')];
    expect(tiles.map((tile) => tile.textContent?.trim())).toEqual([
      'Paper on ink',
      'Ink on paper',
      'Primary',
      'Accent',
      'Captions',
      'Hints',
      'Diamond',
      'Sphere',
      'Chrome',
      'Noir',
      /* Paper's authored forms in the kit's colours (the Glyphfield port, wave 2.3) */
      'Stripes',
      'Backdrop',
    ]);
    expect(
      tiles
        .find((tile) => tile.dataset.control === 'formatOptions.shader.preset.diamond')
        ?.getAttribute('aria-checked'),
    ).toBe('true');
    // the kit's six swatches by role
    const swatches = [
      ...container.querySelectorAll('[data-control^="formatOptions.shader.color."]'),
    ];
    expect(swatches.map((el) => el.getAttribute('data-control'))).toEqual([
      'formatOptions.shader.color.text',
      'formatOptions.shader.color.background',
      'formatOptions.shader.color.caption',
      'formatOptions.shader.color.hint',
      'formatOptions.shader.color.primary',
      'formatOptions.shader.color.accent',
      'formatOptions.shader.color.custom',
    ]);
    // no id and no not captured on the surface
    expect(container.textContent).not.toMatch(/paper:|not captured|sha256/);
    expect(container.textContent).toContain('Liquid metal');
  });

  it('writes one slide.update per release with the controls and the uniforms, and a preset clears both', () => {
    const dispatch = vi.fn<EditorDispatch>(async () => ({}));
    const { container } = render(
      <ShaderSection block={block} deck={deck} write={writeOf(dispatch)} settings={{}} />,
    );
    const range = container.querySelector<HTMLInputElement>(
      '[data-control="formatOptions.shader.frequency.slider"]',
    );
    if (range === null) throw new Error('no slider');
    fireEvent.change(range, { target: { value: '9' } });
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.pointerUp(range);
    expect(dispatch).toHaveBeenCalledTimes(1);
    const [action, input] = dispatch.mock.calls[0] ?? [];
    expect(action).toBe('slide.update');
    const mutations = (input as { mutations: { path: string; value?: unknown }[] }).mutations;
    expect(mutations.map((m) => m.path)).toEqual(['/controls', '/uniforms']);
    expect(mutations[0]?.value).toEqual({ frequency: 9 });
    expect((mutations[1]?.value as Record<string, unknown>).u_repetition).toBeDefined();

    const sphere = container.querySelector<HTMLButtonElement>(
      '[data-control="formatOptions.shader.preset.sphere"]',
    );
    if (sphere === null) throw new Error('no tile');
    previewed.mockClear();
    fireEvent.click(sphere);
    expect(dispatch).toHaveBeenCalledTimes(2);
    const preset = (
      dispatch.mock.calls[1]?.[1] as { mutations: { path: string; value?: unknown }[] }
    ).mutations;
    expect(preset.map((m) => m.path)).toEqual(['/preset']);
    expect(preset[0]?.value).toBe('sphere');
    /* the pick reached the live mount first, with the sphere preset's resolved uniforms (the
       polish round's fix round 2, shaders.panel.preset-tiles) */
    expect(previewed).toHaveBeenCalledTimes(1);
    expect(previewed.mock.calls[0]?.[0]).toBe('shader');
    const pushed = previewed.mock.calls[0]?.[1] ?? {};
    expect(Object.keys(pushed).length).toBeGreaterThan(0);
    expect(pushed).not.toEqual(
      (() => {
        const seen = previewed.mock.calls[0]?.[1];
        return seen === undefined ? {} : { ...seen, u_repetition: 'not the same' };
      })(),
    );
    expect(previewed.mock.invocationCallOrder[0]).toBeLessThan(
      dispatch.mock.invocationCallOrder[1] ?? Infinity,
    );

    // a kit swatch writes the role's palette preset
    const primary = container.querySelector<HTMLButtonElement>(
      '[data-control="formatOptions.shader.color.primary"]',
    );
    if (primary === null) throw new Error('no swatch');
    previewed.mockClear();
    fireEvent.click(primary);
    const colour = (
      dispatch.mock.calls[2]?.[1] as { mutations: { path: string; value?: unknown }[] }
    ).mutations;
    expect(colour[0]).toMatchObject({ path: '/preset', value: 'brand-blue' });
    expect(previewed).toHaveBeenCalledTimes(1);

    // a form preset tile writes its name and pushes Paper's shape in the kit's colours
    const stripes = container.querySelector<HTMLButtonElement>(
      '[data-control="formatOptions.shader.preset.stripes"]',
    );
    if (stripes === null) throw new Error('no form tile');
    previewed.mockClear();
    fireEvent.click(stripes);
    const form = (dispatch.mock.calls[3]?.[1] as { mutations: { path: string; value?: unknown }[] })
      .mutations;
    expect(form).toEqual([expect.objectContaining({ path: '/preset', value: 'stripes' })]);
    expect(previewed.mock.calls[0]?.[1]).toMatchObject({
      u_repetition: 6,
      u_shape: 'circle',
      u_colorBack: '#070707',
    });
  });

  it('hides a parked control while the switch is off and draws it with the switch on', () => {
    const dispatch = vi.fn<EditorDispatch>(async () => ({}));
    const off = render(
      <ShaderSection block={block} deck={deck} write={writeOf(dispatch)} settings={{}} />,
    );
    expect(off.container.querySelector('[data-control="formatOptions.shader.grain"]')).toBeNull();
    expect(
      off.container.querySelector('[data-control="formatOptions.shader.strength"]'),
    ).not.toBeNull();
    cleanup();
    const on = render(
      <ShaderSection
        block={block}
        deck={deck}
        write={writeOf(dispatch)}
        settings={{ advancedTools: true }}
      />,
    );
    expect(
      on.container.querySelector('[data-control="formatOptions.shader.grain"]'),
    ).not.toBeNull();
    expect(screen.getByText(SHADER_WORDS.advanced)).toBeTruthy();
  });

  it('keeps the sentence plus "not used by this pattern" as the tooltip of a control the pattern does not use', () => {
    // liquid metal maps no uniform to Strength (build/integrator.md finding 3): the range is
    // aria-disabled and out of the tab order, never `disabled`, so a hover still shows the plate
    // (the fix round of ship two, verification F.5 item 3)
    vi.useFakeTimers();
    try {
      const dispatch = vi.fn<EditorDispatch>(async () => ({}));
      const { container } = render(
        <ShaderSection block={block} deck={deck} write={writeOf(dispatch)} settings={{}} />,
      );
      const strength = container.querySelector<HTMLInputElement>(
        '[data-control="formatOptions.shader.strength.slider"]',
      );
      const amplitude = container.querySelector<HTMLInputElement>(
        '[data-control="formatOptions.shader.amplitude.slider"]',
      );
      if (strength === null || amplitude === null) throw new Error('no slider');
      expect(strength.disabled).toBe(false);
      expect(strength.getAttribute('aria-disabled')).toBe('true');
      expect(strength.tabIndex).toBe(-1);
      expect(strength.closest('.ts-shader-slider')?.classList.contains('is-off')).toBe(true);
      expect(amplitude.getAttribute('aria-disabled')).toBeNull();
      fireEvent.mouseMove(document.body);
      fireEvent.mouseEnter(strength);
      vi.advanceTimersByTime(400);
      /* the plate names the control; the sentence is its accessible description (decision 5) */
      const plate = document.querySelector<HTMLElement>('.pt-tip');
      expect(plate?.hidden).toBe(false);
      const unused = strength.closest('[data-tip]')?.getAttribute('aria-description') ?? '';
      expect(unused).toContain('how strong the effect is');
      expect(unused.toLowerCase()).toContain('not used by this pattern');
      // the gesture is refused: a change writes nothing and previews nothing
      fireEvent.change(strength, { target: { value: '1.8' } });
      fireEvent.pointerUp(strength);
      expect(dispatch).not.toHaveBeenCalled();
      hideTooltip();
      fireEvent.mouseMove(document.body);
      fireEvent.mouseEnter(amplitude);
      vi.advanceTimersByTime(400);
      const used = amplitude.closest('[data-tip]')?.getAttribute('aria-description') ?? '';
      expect(used).toContain('how far the pattern moves from rest');
      expect(used.toLowerCase()).not.toContain('not used');
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws a placed shader ground as a target and re-renders it through slide.setBackgroundMaterial', () => {
    // the covering picture Change background > Shader > Place writes (FEATURES.md 5.1) has the
    // Shader section as its home (5.3): the recipe read off the asset, no slider groups, one
    // slide.setBackgroundMaterial per tile or swatch with the picture's dither carried over
    const asset = {
      id: 'bg-liquid-metal-diamond-5500',
      role: 'frame',
      alt: 'The liquid metal shader',
      twins: { light: 'assets/bg.png', dark: 'assets/bg.png' },
      size: [3200, 1800],
      scale: 2,
      inline: 'never',
      source: {
        kind: 'material',
        materialId: 'paper:liquid-metal',
        uniforms: { u_repetition: 4 },
        size: [3200, 1800],
        timeMs: 5500,
        backend: 'swiftshader',
        renderer: 'SwiftShader',
        recipeKey: 'sha256:0',
      },
      ext: { preset: 'diamond' },
    } as unknown as Asset;
    const groundDeck = { ...deck, assets: { ...deck.assets, [asset.id]: asset } } as Deck;
    const picture: PictureBlock = {
      id: 'bg',
      type: 'picture',
      asset: asset.id,
      pos: { x: 0, y: 0, w: 1600, h: 900, z: 0 },
      dither: { pattern: 'bayer8', strength: 1 },
    };
    expect(isShaderGround(picture, groundDeck)).toBe(true);
    expect(isShaderGround({ ...picture, asset: 'missing' }, groundDeck)).toBe(false);
    expect(isShaderGround(block, groundDeck)).toBe(false);
    const dispatch = vi.fn<EditorDispatch>(async () => ({}));
    const { container } = render(
      <ShaderSection block={picture} deck={groundDeck} write={writeOf(dispatch)} settings={{}} />,
    );
    const root = container.querySelector('.ts-shader');
    expect(root?.getAttribute('data-ground')).toBe('1');
    expect(container.textContent).toContain('Liquid metal');
    expect(container.textContent).toContain(SHADER_WORDS.ground);
    const titles = [...container.querySelectorAll('.ts-shader-group-title')].map((el) =>
      el.textContent?.trim(),
    );
    expect(titles).toEqual([
      SHADER_WORDS.preset,
      SHADER_WORDS.colors,
      SHADER_WORDS.still,
      SHADER_WORDS.advanced,
    ]);
    expect(container.querySelector('input[data-control$=".slider"]')).toBeNull();
    expect(
      container
        .querySelector('[data-control="formatOptions.shader.preset.diamond"]')
        ?.getAttribute('aria-checked'),
    ).toBe('true');
    const chrome = container.querySelector<HTMLButtonElement>(
      '[data-control="formatOptions.shader.preset.chrome"]',
    );
    if (chrome === null) throw new Error('no tile');
    fireEvent.click(chrome);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]?.[0]).toBe('slide.setBackgroundMaterial');
    expect(dispatch.mock.calls[0]?.[1]).toEqual({
      baseRevision: 12,
      slideIds: ['free'],
      materialId: 'paper:liquid-metal',
      preset: 'chrome',
      anchor: 5500,
      dither: { pattern: 'bayer8', strength: 1 },
    });
    const primary = container.querySelector<HTMLButtonElement>(
      '[data-control="formatOptions.shader.color.primary"]',
    );
    if (primary === null) throw new Error('no swatch');
    fireEvent.click(primary);
    expect(dispatch.mock.calls[1]?.[1]).toMatchObject({ preset: 'brand-blue', anchor: 5500 });
    expect(container.textContent).not.toMatch(/paper:|not captured|sha256/);
  });
  it('draws the Still group for a moving pattern only; a held scrubber previews, the release and Pause write one whole ms', () => {
    const still = render(
      <ShaderSection
        block={{ ...block, materialId: 'paper:static-radial-gradient', preset: undefined }}
        deck={deck}
        write={writeOf(vi.fn<EditorDispatch>(async () => ({})))}
        settings={{}}
      />,
    );
    expect(
      still.container.querySelector('[data-control="formatOptions.shader.still.play"]'),
    ).toBeNull();
    cleanup();

    framed.mockClear();
    sped.mockClear();
    const dispatch = vi.fn<EditorDispatch>(async () => ({}));
    const { container } = render(
      <ShaderSection block={block} deck={deck} write={writeOf(dispatch)} settings={{}} />,
    );
    // the live mount holds the still on show: the anchor (5500 when absent) at speed 0
    expect(framed).toHaveBeenCalledWith('shader', 5500);
    expect(sped).toHaveBeenCalledWith('shader', 0);
    const time = container.querySelector<HTMLInputElement>(
      '[data-control="formatOptions.shader.still.time"]',
    );
    expect(time?.value).toBe('5.50');
    const range = container.querySelector<HTMLInputElement>(
      '[data-control="formatOptions.shader.still.scrubber"]',
    );
    if (range === null) throw new Error('no scrubber');
    expect(range.max).toBe('60');
    // held: the live mount moves and nothing is written
    fireEvent.pointerDown(range);
    fireEvent.change(range, { target: { value: '7.25' } });
    expect(framed).toHaveBeenLastCalledWith('shader', 7250);
    expect(dispatch).not.toHaveBeenCalled();
    // the release writes /anchor once, in whole ms
    fireEvent.pointerUp(document);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]?.[0]).toBe('slide.update');
    expect(dispatch.mock.calls[0]?.[1]).toMatchObject({
      mutations: [{ op: 'block.set', blockId: 'shader', path: '/anchor', value: 7250 }],
    });
    // Play runs the mount from the still at the block's speed; Pause writes the moment it shows
    const play = container.querySelector<HTMLButtonElement>(
      '[data-control="formatOptions.shader.still.play"]',
    );
    if (play === null) throw new Error('no play');
    fireEvent.click(play);
    expect(sped).toHaveBeenLastCalledWith('shader', 1);
    expect(play.getAttribute('aria-pressed')).toBe('true');
    liveMs = 9000.6;
    fireEvent.click(play);
    expect(sped).toHaveBeenLastCalledWith('shader', 0);
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch.mock.calls[1]?.[1]).toMatchObject({
      mutations: [{ op: 'block.set', path: '/anchor', value: 9001 }],
    });
    // a typed time in seconds writes on Enter
    if (time === null) throw new Error('no time');
    fireEvent.change(time, { target: { value: '61' } });
    fireEvent.keyDown(time, { key: 'Enter' });
    expect(dispatch.mock.calls[2]?.[1]).toMatchObject({
      mutations: [{ op: 'block.set', path: '/anchor', value: 60000 }],
    });
    liveMs = 7251.4;
  });
  it('leaves the pattern moving with Play animated patterns on, until a person stops it', () => {
    stampLivePreference('on');
    framed.mockClear();
    sped.mockClear();
    const dispatch = vi.fn<EditorDispatch>(async () => ({}));
    const { container } = render(
      <ShaderSection block={block} deck={deck} write={writeOf(dispatch)} settings={{}} />,
    );
    const play = container.querySelector<HTMLButtonElement>(
      '[data-control="formatOptions.shader.still.play"]',
    );
    expect(play?.getAttribute('aria-pressed')).toBe('true');
    expect(sped).not.toHaveBeenCalled();
    fireEvent.click(play!);
    expect(play?.getAttribute('aria-pressed')).toBe('false');
    expect(sped).toHaveBeenLastCalledWith('shader', 0);
    stampLivePreference('show');
  });
});
