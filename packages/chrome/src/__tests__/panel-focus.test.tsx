// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { Panel } from '../Panel';

// Every panel hands the focus back to the control that opened it (docs/REBUILD.md R4), and only
// when the panel held the focus: a click that moved the focus elsewhere keeps it there.

afterEach(cleanup);

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" data-testid="opener" onClick={() => setOpen(true)}>
        Themes
      </button>
      <input data-testid="elsewhere" aria-label="Elsewhere" />
      <button type="button" data-testid="outside-close" onClick={() => setOpen(false)}>
        Close from outside
      </button>
      {open ? (
        <Panel title="Themes" onClose={() => setOpen(false)} control="panel.themes">
          <input data-testid="inside" aria-label="Inside" />
        </Panel>
      ) : null}
    </div>
  );
}

describe('Panel focus return (docs/REBUILD.md R4)', () => {
  it('returns the focus to the opener when the panel closes from its X', () => {
    const view = render(<Page />);
    const opener = view.getByTestId('opener');
    opener.focus();
    fireEvent.click(opener);
    const x = view.container.querySelector<HTMLButtonElement>(
      '[data-control="panel.themes.close"]',
    );
    expect(x).not.toBeNull();
    act(() => x!.focus());
    fireEvent.click(x!);
    expect(view.container.querySelector('.ts-panel')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('leaves the focus where a person moved it outside the panel', () => {
    const view = render(<Page />);
    const opener = view.getByTestId('opener');
    opener.focus();
    fireEvent.click(opener);
    act(() => view.getByTestId('inside').focus());
    const elsewhere = view.getByTestId('outside-close');
    act(() => elsewhere.focus());
    fireEvent.click(elsewhere);
    expect(view.container.querySelector('.ts-panel')).toBeNull();
    expect(document.activeElement).toBe(elsewhere);
  });
});
