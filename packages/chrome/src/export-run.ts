import type { ExportFontSet, ExportFormat, ExportMode } from '@turboslide/schema/export';

/** What a PPTX run is asked for: the Download window writes it and the route runs it. */
export type ExportOptions = {
  format: Extract<ExportFormat, 'pptx'>;
  mode: ExportMode;
  theme: ('light' | 'dark')[];
  fonts: ExportFontSet;
  /** Editable text mode: embed the export faces as fntdata parts */
  embedFonts?: true;
  headings?: 'raster';
  verify: boolean;
};

/** What the server reports about the export surface (apps/studio/src/server/download.ts). */
export type ExportCapabilities = {
  /** the worker runs in this process, so produced files can be streamed back */
  downloads: boolean;
  worker: 'local' | 'http';
};

/** A run in flight: the label of the entry that started it and the worker's last log line. */
export type ExportProgress = {
  label: string;
  line?: string;
  /**
   * The report rows the route wrote while the export runs: the Download dialog draws each as
   * `dialog.download.report.<id>` under the progress sentence and the direct path says it once.
   */
  rows?: ReadonlyArray<{ id: string; text: string }>;
};
