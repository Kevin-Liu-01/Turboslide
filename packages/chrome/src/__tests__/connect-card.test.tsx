// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ExportReport } from '@turboslide/schema/export';

import { connectCommands } from '../connect-commands';
import { ExportReportCard } from '../ExportReportCard';

// The two commands an agent moves a deck with (docs/deck-transfer.md), and the export report's
// buttons, which carry the chrome's tooltip and a name and never a native title.

afterEach(cleanup);

describe('connectCommands', () => {
  it('fills the URL and the deck id into both commands and names the token only when required', () => {
    const open = connectCommands('https://turboslide.vercel.app', 'gt-brand', false);
    expect(open.push).toBe('turboslide deck push gt-brand --to https://turboslide.vercel.app');
    expect(open.pull).toBe('turboslide deck pull gt-brand --from https://turboslide.vercel.app');
    const gated = connectCommands('https://turboslide.vercel.app', 'gt-brand', true);
    expect(gated.push).toContain('--token <TURBOSLIDE_TOKEN>');
  });
});

describe('no native tooltips (Tools > Preferences > Show tooltips)', () => {
  it('the export report card sets no title; its buttons carry the chrome’s tip and a name', () => {
    const report = {
      deckId: 'q4',
      revision: 1,
      format: 'pdf',
      mode: 'flatten',
      theme: 'light',
      fontSet: 'exact',
      files: [],
      fonts: { embedded: [], requiredOnViewer: [], substitutedIn: [] },
      slides: [],
      perfect: true,
      passed: true,
      geometryInBounds: true,
      residual: [],
    } as unknown as ExportReport;
    render(
      <ExportReportCard
        run={{
          kind: 'export',
          /* the export menu's input names pptx; the report's format names the PDF */
          input: {
            format: 'pptx',
            mode: 'flatten',
            theme: ['light'],
            fonts: 'exact',
            verify: false,
          },
          report,
          downloads: [{ name: 'Pipeline review.pdf', bytes: 59_997 }],
          jobId: 'job',
          ms: 4300,
        }}
        downloads
        onDownload={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(document.querySelectorAll('[title]')).toHaveLength(0);
    const download = document.querySelector('[data-control="export.download.Pipeline review.pdf"]');
    expect(download?.getAttribute('aria-label')).toBe('Download Pipeline review.pdf');
    expect(download?.getAttribute('data-tip')).toBe('Download');
    const close = document.querySelector('[data-control="export.report.close"]');
    expect(close?.getAttribute('aria-label')).toBe('Close the report');
    expect(close?.getAttribute('data-tip')).toBe('Close');
  });
});
