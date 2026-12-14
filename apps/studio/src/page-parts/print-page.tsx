'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { DialogCheck } from '@turboslide/chrome/Dialog';
import { Select } from '@turboslide/chrome/Select';
import { DOWNLOAD_WORDS, downloadFromPage, fileNameOf } from '@turboslide/chrome/download';
import { PRESENT, SNACKBARS, STUB_PREFIX } from '@turboslide/chrome/menus/strings';
import { Snackbar, useSnackbar } from '@turboslide/chrome/Snackbar';
import { tipProps } from '@turboslide/chrome/Tooltip';
import { TurboslideMark } from '@turboslide/chrome/TurboslideMark';
import type { FrameBand } from '@turboslide/render/stage';
import { bandForSlide } from '@turboslide/render/stage';
import { Frame } from '@turboslide/viewer/Frame';
import { SHEET_H, SHEET_W } from '@turboslide/viewer/model';
import type { ViewerSlide } from '@turboslide/viewer/model';
import { applyThemeToTree } from '@turboslide/viewer/theme';
import type { Theme } from '@turboslide/viewer/theme';

import { useMountEffect } from '../components/useMountEffect';
import {
  EXPORT_POLL_MS,
  exportCapabilities,
  pollExport,
  startExport,
  syncExport,
} from '../rpc/download';
import type { DeckPayload } from '../server/decks';
import { useSearch } from './navigation';
import { PRINT_FIT_SCRIPT } from './print-fit';
import { validatePrintSearch } from './print-search';
import type { PrintLayout } from './print-search';

import './print-page.css';

/**
 * Print settings and preview, /print/:deckId (gslides-parity SPEC 6.8; R03 c.2 "Print preview
 * toolbar"): the deck one sheet per page with Google's toolbar. Left, "Close preview"; then the
 * layout dropdown ("1 slide without notes", "1 slide with notes"; the handouts of 2, 3, 4, 6 and 9
 * per page are Later inside it), "Include skipped slides" (off, SPEC 7.2.1); right, "Download as
 * PDF" (the Download dialog's PDF path, `export.run` with format pdf through the same server
 * functions the editor's export uses) and "Print" (the browser's dialog through `window.print()`
 * with `@page { size: 13.333in 7.5in; margin: 0 }`). The route is the fallback of SPEC 7.6 when
 * the worker's PDF misses its gate: Print then Save as PDF in the browser's dialog. The payload
 * comes from `getDeck` with the notes and the skipped slides, so both toggles need no refetch;
 * a deck in the trash prints (its owner may want the paper before Delete forever). `noindex`.
 * This is the page's client part; the server part is app/(slides)/print/[deckId]/page.tsx and
 * the read with its retries is print-load.ts.
 */

/** The layout options of the dropdown; the handouts are present and disabled (Later). */
const LAYOUTS: ReadonlyArray<{ value: string; label: string; later?: true }> = [
  { value: 'slides', label: '1 slide without notes' },
  { value: 'notes', label: '1 slide with notes' },
  { value: 'handout-2', label: 'Handout (2 slides per page)', later: true },
  { value: 'handout-3', label: 'Handout (3 slides per page)', later: true },
  { value: 'handout-4', label: 'Handout (4 slides per page)', later: true },
  { value: 'handout-6', label: 'Handout (6 slides per page)', later: true },
  { value: 'handout-9', label: 'Handout (9 slides per page)', later: true },
];

const HANDOUT_STUB = `${STUB_PREFIX}. Handouts need a page layout the renderer does not have`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function PrintPage({ payload, deckId }: { payload: DeckPayload; deckId: string }) {
  const router = useRouter();
  const params = useSearch();
  const search = useMemo(() => validatePrintSearch(Object.fromEntries(params)), [params]);
  /* Esc is the key Close Preview's tooltip names. A key something on the page took first (the
     layout dropdown closing its list) is left to it, and the return is the cut the link makes
     (no view transition, the comment on the link says why) */
  useMountEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      router.push(`/edit/${encodeURIComponent(deckId)}`);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  const snackbar = useSnackbar();
  const [layout, setLayout] = useState<PrintLayout>(search.layout ?? 'slides');
  const [includeSkipped, setIncludeSkipped] = useState(search.skipped === 1);
  const [pdf, setPdf] = useState<string | null>(null);
  /* the deck's own appearance unless the address names one (docs/archive/rounds/POLISH.md item 77): the preview
     drew every light deck as black pages while the PDF it downloaded was light */
  const theme: Theme = search.theme ?? payload.theme;
  const skipped = useMemo(() => new Set(payload.skipped), [payload.skipped]);
  /* the page announces hydration (`data-hydrated`, the home page's convention): the server
     renders the bar, and a click on Include skipped slides before React attaches its handler
     toggles nothing, so a driver waits for the mark (core/export.spec.ts, the integrator) */
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    root.current?.setAttribute('data-hydrated', '');
  }, []);

  const slides = useMemo(
    () => payload.deck.slides.filter((slide) => includeSkipped || !skipped.has(slide.id)),
    [payload.deck.slides, includeSkipped, skipped],
  );

  const [pdfBusy, setPdfBusy] = useState(false);
  const downloadPdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    setPdf(DOWNLOAD_WORDS.preparing('pdf'));
    /* the file follows the preview (docs/FOCUS.md rank 25, `export.print.download-pdf-follows-preview`):
       the builder drops a skipped slide unless `includeSkipped` travels, whatever `slideIds` says
       (packages/render/src/print.ts `renderPrintDocument`), and the notes layout asks for the notes
       with `includeNotes` (the builder carries them once it draws the notes page) */
    const input = {
      format: 'pdf' as const,
      theme: [theme],
      slideIds: slides.map((slide) => slide.id),
      ...(includeSkipped ? { includeSkipped: true } : {}),
      ...(layout === 'notes' ? { includeNotes: true } : {}),
    };
    try {
      const caps = await exportCapabilities();
      let url: string | null = null;
      if (caps.sync) {
        const answer = await syncExport({ deckId, input });
        url = answer.files.find((file) => file.name.endsWith('.pdf'))?.url ?? null;
      } else {
        const job = await startExport({ deckId, input });
        for (;;) {
          const poll = await pollExport({ jobId: job.jobId });
          if (poll.status === 'failed') throw new Error(poll.error ?? 'the export failed');
          if (poll.status === 'done') {
            url = poll.downloads?.find((file) => file.name.endsWith('.pdf'))?.url ?? null;
            break;
          }
          await sleep(EXPORT_POLL_MS);
        }
      }
      if (url === null) throw new Error('the export produced no PDF');
      /* the file is named after the title, and the button is live again the moment the file is
         saved (docs/archive/rounds/POLISH.md items 83 and 86; audit-pages item 39) */
      const name = fileNameOf(payload.deck.title, deckId, 'pdf');
      const saved = await downloadFromPage(url, { name });
      setPdf(null);
      snackbar.show(DOWNLOAD_WORDS.saved(saved?.name ?? name));
    } catch (error) {
      // the worker has no PDF builder yet, or the gate refused it: the browser's dialog stands in
      console.error('turboslide print: the PDF export was refused', error);
      setPdf(null);
      snackbar.show(SNACKBARS.pdfUnavailable);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <main
      ref={root}
      className="ts-print"
      data-layout={layout}
      data-theme={theme}
      data-control="print.page"
    >
      {/* the theme's sprite once per document, so the frames' <use href="#gt-mark"> resolve (DeckViewer does the same) */}
      <div
        className="ts-sprite"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: payload.sprite }}
      />
      <header className="ts-print-bar" data-control="print.bar">
        {/* Close preview runs no route view transition (it names no `transitionTypes`; docs/FOCUS.md rank 37,
            `export.print.file-menu-after-close`; VERIFICATION C2-F25): while a view transition
            is active the browser hit tests the `::view-transition` pseudo tree and not the live
            document, so a click on the editor's File title in the window after the editor paints
            reaches nothing (measured on 4381: `:active-view-transition` true at the click,
            `elementFromPoint` the root element, `::view-transition-new(pt-stage)` running for the
            enter duration after its 60 ms delay; `pointer-events: none` on the pseudo tree does
            not restore the hit test). The editor's chrome is the same frame the print bar left,
            so the return is a cut and the first click lands. */}
        <Link
          href={`/edit/${encodeURIComponent(deckId)}`}
          className="pt-ib is-text"
          data-control="print.close"
          {...tipProps({ name: 'Close Preview', doc: 'Back to the editor.', key: 'Esc' })}
        >
          <span className="pt-lb">Close Preview</span>
        </Link>
        <span className="ts-print-title">
          {/* the Turboslide mark at 20 px before the title (gslides-parity SPEC-4 1.10); the GT mark stays the theme's, on the sheet */}
          <TurboslideMark size={24} />
          <span>{payload.deck.title}</span>
        </span>
        <span className="ts-print-layout">
          <Select
            value={layout}
            options={LAYOUTS.map((option) => ({
              value: option.value,
              label: option.label,
              ...(option.later ? { disabled: true } : {}),
            }))}
            label="Layout"
            control="print.layout"
            onChange={(picked) => setLayout(picked === 'notes' ? 'notes' : 'slides')}
            tip={{
              name: 'Layout',
              doc: `One slide per page, with or without its speaker notes. ${HANDOUT_STUB}.`,
            }}
          />
        </span>
        {/* the chrome's DialogCheck (docs/archive/rounds/POLISH.md item 83; audit-pages item 39): a tick in the
            box, not a filled square */}
        <DialogCheck
          label="Include skipped slides"
          checked={includeSkipped}
          onChange={setIncludeSkipped}
          control="print.skipped"
          doc={`Prints the ${payload.skipped.length} skipped slide${payload.skipped.length === 1 ? '' : 's'} too`}
        />
        <span className="ts-print-spacer" />
        {pdf !== null ? (
          <span className="ts-print-progress" role="status">
            {pdf}
          </span>
        ) : null}
        <button
          type="button"
          className="pt-ib is-text"
          data-control="print.pdf"
          disabled={pdfBusy}
          onClick={() => void downloadPdf()}
          {...tipProps({
            name: 'Download as PDF',
            doc: 'One slide per page, every slide shown here.',
          })}
        >
          <span className="pt-lb">Download as PDF</span>
        </button>
        <button
          type="button"
          className="pt-ib is-text is-solid"
          data-control="print.print"
          onClick={() => window.print()}
          {...tipProps({
            name: 'Print',
            doc: "Opens the browser's print dialog, which also has Save as PDF.",
            key: 'Cmd P',
          })}
        >
          <span className="pt-lb">Print</span>
        </button>
      </header>

      <section className="ts-print-pages" data-control="print.pages" data-count={slides.length}>
        {slides.map((slide, index) => (
          <PrintPage1
            key={slide.id}
            slide={slide}
            index={index}
            total={slides.length}
            theme={theme}
            withNotes={layout === 'notes'}
            skipped={skipped.has(slide.id)}
            {...(payload.deck.band === undefined ? {} : { band: payload.deck.band })}
          />
        ))}
        {/* the fit before first paint (gslides-parity SPEC-3 9.2 R1): every sheet's --k from its own
            width as the parser reaches this script, so the server frame is already at scale and the
            observer above only follows resizes; the sheets suppress the hydration warning for it.
            The proxy admits it by its hash (print-fit.ts) */}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PRINT_FIT_SCRIPT }} />
      </section>
      <Snackbar message={snackbar.message} onDismiss={snackbar.dismiss} />
    </main>
  );
}

function PrintPage1({
  slide,
  index,
  total,
  theme,
  withNotes,
  skipped,
  band,
}: {
  slide: ViewerSlide;
  index: number;
  total: number;
  theme: Theme;
  /** the brand kit's frame band (docs/archive/rounds/PRODUCT.md 4.1) */
  band?: FrameBand;
  withNotes: boolean;
  skipped: boolean;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  /* the sheet scales to its box on screen (--k = width / 1600); the print stylesheet fixes the
     box to the page and sets --k itself, since no observer runs inside the print layout */
  useMountEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const fit = () => {
      const w = el.clientWidth;
      if (w) el.style.setProperty('--k', String(w / SHEET_W));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  });

  useLayoutEffect(() => {
    if (body.current) applyThemeToTree(body.current, theme);
  }, [slide.html, theme]);

  return (
    <article
      className="ts-print-page"
      data-slide={slide.id}
      data-skipped={skipped ? '' : undefined}
      aria-label={`Slide ${index + 1}${skipped ? ', skipped' : ''}`}
    >
      <div ref={sheet} className="ts-print-sheet" suppressHydrationWarning>
        <div className="ts-sheet sheet" data-theme={theme}>
          <div className="ts-stage stage">
            <Frame
              index={index}
              total={total}
              counter={slide.counter ?? true}
              {...(band === undefined ? {} : { band: bandForSlide(band, slide) })}
            />
            <div ref={body} className="pt-slide" dangerouslySetInnerHTML={{ __html: slide.html }} />
          </div>
        </div>
      </div>
      {withNotes ? (
        <div className="ts-print-notes" data-control={`print.notes.${slide.id}`}>
          <b>{PRESENT.notes}</b>
          <p>
            {slide.notes !== undefined && slide.notes.trim() !== '' ? slide.notes : PRESENT.noNotes}
          </p>
        </div>
      ) : null}
    </article>
  );
}

/** The sheet's aspect, exported for the stylesheet's page geometry comment. */
export const PRINT_SHEET = { width: SHEET_W, height: SHEET_H } as const;
