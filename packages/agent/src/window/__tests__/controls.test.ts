// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { matchControl, setControlValue } from '../controls.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a control with other names', () => {
  it('is found by an id or a label it took over, and its own name still comes first', () => {
    document.body.innerHTML = `
      <label><input aria-label="Space before" data-control="format.spaceBefore" /></label>
      <label data-control-also="block.t.typography.columns">
        <input aria-label="Columns" data-control="format.columns" />
      </label>`;
    const before = document.querySelector('input') as HTMLInputElement;
    before.dataset.controlAlso = ['block.t.typography.spaceBefore', 't: Space before'].join('\n');
    expect(matchControl('format.spaceBefore')).toBe(before);
    expect(matchControl('t: Space before')).toBe(before);
    expect(matchControl('block.t.typography.columns').dataset.control).toBe('format.columns');
    setControlValue('block.t.typography.spaceBefore', 24);
    expect(before.value).toBe('24');
    expect(() => matchControl('block.t.typography.spaceAfter')).toThrow(RangeError);
  });
});
