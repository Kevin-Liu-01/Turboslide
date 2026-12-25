// Written by scripts/site/capture.mjs --only figures with the pictures in
// apps/studio/public/docs/figures (docs/SITE.md section 6); do not edit by hand. Each docs figure's
// crop in CSS pixels, the phone's narrower crop where it has one, and the leader's place under it
// as a share of each crop's width.

export type FigureSize = {
  width: number;
  height: number;
  phone?: { width: number; height: number };
  leader?: { label: string; at: number; phoneAt?: number };
};

export const FIGURE_SIZES: Record<string, FigureSize> = {
  'editor-top': {
    width: 755,
    height: 116,
    phone: {
      width: 290,
      height: 68,
    },
  },
  'title-row-share': {
    width: 424,
    height: 68,
    leader: {
      label: 'Share',
      at: 33.4,
      phoneAt: 17.2,
    },
    phone: {
      width: 341,
      height: 68,
    },
  },
  'share-dialog': {
    width: 520,
    height: 652,
  },
  'file-download': {
    width: 708,
    height: 558,
  },
  'themes-panel': {
    width: 320,
    height: 416,
  },
  'viewer-bar': {
    width: 718,
    height: 68,
  },
};
