// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { lookNow, resetLook } from '../customize';
import { CustomizeWindow, PageCustomize, hueName } from '../CustomizeWindow';

afterEach(() => {
  cleanup();
  resetLook();
  localStorage.clear();
});

const control = (id: string): HTMLElement => {
  const el = document.querySelector<HTMLElement>(`[data-control="${id}"]`);
  if (el === null) throw new Error(`no ${id}`);
  return el;
};

function open(over: Partial<Parameters<typeof CustomizeWindow>[0]> = {}) {
  const props = {
    onClose: vi.fn(),
    appearance: 'system' as const,
    onAppearance: vi.fn(),
    canMatch: true,
    reduceMotion: false,
    showTooltips: true,
    onPreference: vi.fn(),
    parts: { slides: true, onSlides: vi.fn(), notes: true, onNotes: vi.fn() },
    ...over,
  };
  render(<CustomizeWindow {...props} />);
  return props;
}

describe('Customize', () => {
  it('is a window that takes the focus, blocks nothing and closes on Escape', () => {
    const { onClose } = open();
    const window = screen.getByRole('dialog', { name: 'Customize' });
    expect(window.getAttribute('aria-modal')).toBeNull();
    expect(document.activeElement).toBe(window);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps its plain keys from the editor and lets Undo through', () => {
    open();
    const heard = vi.fn();
    document.body.addEventListener('keydown', heard);
    fireEvent.keyDown(control('customize.hue'), { key: 'ArrowRight' });
    expect(heard).not.toHaveBeenCalled();
    fireEvent.keyDown(control('customize.hue'), { key: 'z', metaKey: true });
    expect(heard).toHaveBeenCalledOnce();
    document.body.removeEventListener('keydown', heard);
  });

  it('turns the hue and the strength from the keyboard', () => {
    open();
    fireEvent.keyDown(control('customize.hue'), { key: 'ArrowRight' });
    expect(lookNow()).toMatchObject({ colour: 'hue', hue: 267 });
    fireEvent.keyDown(control('customize.hue'), { key: 'ArrowUp' });
    expect(lookNow().strength).toBe(1.1);
    expect(hueName(267)).toBe('Blue');
  });

  it('hides the slide list and brings it back where it is asked for', () => {
    const { parts } = open();
    fireEvent.click(control('customize.slides.none'));
    expect(parts?.onSlides).toHaveBeenCalledWith(false);
    cleanup();
    const hidden = open({
      parts: { slides: false, onSlides: vi.fn(), notes: true, onNotes: vi.fn() },
    });
    fireEvent.click(control('customize.slides.right'));
    expect(hidden.parts?.onSlides).toHaveBeenCalledWith(true);
    expect(lookNow().slides).toBe('right');
  });

  it('hides a tool on a press and moves one with Alt and an arrow, never past Hide the menus', () => {
    open();
    const print = control('customize.tool.print');
    fireEvent.click(print);
    expect(print.getAttribute('aria-pressed')).toBe('false');
    expect(lookNow().hiddenTools).toEqual(['toolbar.print']);
    fireEvent.click(print);
    expect(lookNow().hiddenTools).toEqual([]);
    fireEvent.keyDown(control('customize.tool.newSlide'), { key: 'ArrowLeft', altKey: true });
    expect(lookNow().toolOrder.slice(0, 2)).toEqual(['toolbar.newSlide', 'toolbar.search']);
    fireEvent.keyDown(control('customize.tool.theme'), { key: 'ArrowRight', altKey: true });
    expect(lookNow().toolOrder.at(-1)).not.toBe('toolbar.theme');
  });

  it('resets everything it holds', () => {
    fireEvent.click((open(), control('customize.corners.square')));
    cleanup();
    const { onAppearance, onPreference } = open({ appearance: 'dark', reduceMotion: true });
    fireEvent.click(control('customize.reset'));
    expect(lookNow().corners).toBe('round');
    expect(onAppearance).toHaveBeenCalledWith('system');
    expect(onPreference).toHaveBeenCalledWith('reduceMotion', false);
  });

  it('keeps the editor’s other settings when a page without one changes a preference', () => {
    localStorage.setItem('ts-editor-settings', JSON.stringify({ snapGrid: true }));
    render(<PageCustomize onClose={() => undefined} />);
    fireEvent.click(control('customize.reduceMotion'));
    expect(JSON.parse(localStorage.getItem('ts-editor-settings') ?? '')).toEqual({
      snapGrid: true,
      reduceMotion: true,
    });
    expect(document.querySelector('[data-control="customize.appearance.match"]')).toBeNull();
  });
});
