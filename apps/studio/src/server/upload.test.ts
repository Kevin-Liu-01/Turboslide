import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { setSecurityLogSink } from './log';
import { sanitizeLogoSvg } from './logo-sanitize';
import {
  SVG_UPLOAD_MAX_BYTES,
  SVG_UPLOAD_WORDS,
  UPLOAD_CONTENT_TYPES,
  UPLOAD_REASONS,
  receiveUpload,
  sanitizeUploadSvg,
  uploadFailureReason,
  verifyUploadToken,
} from './upload';

// The presigned upload's refusals in the seller's words (the product round, docs/archive/rounds/PRODUCT.md
// section 2 rank 10; research 07 rule 22): every refusal the route answers carries one of three
// sentences under `reason`, beside the API's own line, and never a code or an action id.

const state = mkdtempSync(join(tmpdir(), 'turboslide-upload-'));
const previous = {
  store: process.env.TURBOSLIDE_STORE,
  secret: process.env.TURBOSLIDE_DOWNLOAD_SECRET,
  root: process.env.TURBOSLIDE_ROOT,
};

beforeAll(() => {
  setSecurityLogSink(() => undefined);
});

afterAll(() => {
  setSecurityLogSink(undefined);
  rmSync(state, { recursive: true, force: true });
  for (const [key, value] of [
    ['TURBOSLIDE_STORE', previous.store],
    ['TURBOSLIDE_DOWNLOAD_SECRET', previous.secret],
    ['TURBOSLIDE_ROOT', previous.root],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

afterEach(() => undefined);

describe('the seller’s reason of a refused upload', () => {
  it('names three sentences and maps every refusal to one of them', () => {
    expect(UPLOAD_REASONS.notPicture).toBe('the file is not a picture');
    expect(UPLOAD_REASONS.unfinished).toBe('the upload did not finish');
    expect(UPLOAD_REASONS.tooLarge(25 * 1024 * 1024)).toBe('the file is over 25 MB');
    expect(
      uploadFailureReason({ code: 'payload_too_large', status: 413, maxBytes: 50 * 1024 * 1024 }),
    ).toBe('the file is over 50 MB');
    expect(uploadFailureReason({ code: 'not_picture', status: 400 })).toBe(
      'the file is not a picture',
    );
    expect(uploadFailureReason({ code: 'upload_refused', status: 413 })).toBe(
      'the upload did not finish',
    );
    for (const sentence of [UPLOAD_REASONS.notPicture, UPLOAD_REASONS.unfinished]) {
      expect(sentence).not.toMatch(/[—]|asset\.add|upload_refused|[A-Z]/);
    }
    expect(UPLOAD_CONTENT_TYPES).toEqual([
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/gif',
      'image/svg+xml',
    ]);
  });

  it('names the two svg sentences of the vector round and the cap the sanitizer runs under; notSvg is gone', () => {
    // docs/archive/rounds/VECTOR.md 4.2, 4.7: the sanitizer's words for an upload, whole sentences with a capital
    expect(SVG_UPLOAD_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(UPLOAD_REASONS.svgTooLarge(SVG_UPLOAD_MAX_BYTES)).toBe('The SVG file is over 2 MB');
    expect(UPLOAD_REASONS.svgBroken).toBe('Turboslide can’t read this SVG file');
    expect(SVG_UPLOAD_WORDS.tooLarge(SVG_UPLOAD_MAX_BYTES)).toBe('The SVG file is over 2 MB');
    expect(SVG_UPLOAD_WORDS.broken).toBe('Turboslide can’t read this SVG file');
    for (const sentence of [
      UPLOAD_REASONS.svgTooLarge(SVG_UPLOAD_MAX_BYTES),
      UPLOAD_REASONS.svgBroken,
    ])
      expect(sentence).not.toMatch(/[—]|asset\.add|svg is not accepted here|\.$/);
    expect((UPLOAD_REASONS as Record<string, unknown>)['notSvg']).toBeUndefined();
    expect(uploadFailureReason({ code: 'not_svg', status: 400 })).toBe('the upload did not finish');
  });

  it('sanitizes an svg the way every way in stores it: the core gate fixture loses its four, the cap and the broken file refuse', () => {
    // the intake policy (actions.ts) and the bundle import (bundle-core.ts) both call this; the
    // fixture is the one core/svg.spec.ts uploads in svg.sanitize.script-and-handlers
    const fixtures = join(import.meta.dirname, '..', '..', 'e2e', 'fixtures');
    const unsafe = new Uint8Array(readFileSync(join(fixtures, 'unsafe.svg')));
    const clean = sanitizeUploadSvg(unsafe);
    expect(clean.svg).not.toMatch(/<script/i);
    expect(clean.svg).not.toMatch(/\son[a-z]+\s*=/i);
    expect(clean.svg).not.toMatch(/<foreignObject/i);
    expect(clean.svg).not.toMatch(/href\s*=\s*["']https?:/i);
    expect(clean.removed).toEqual(expect.arrayContaining(['script', 'foreignObject', 'image']));
    const dataImage = sanitizeUploadSvg(
      new Uint8Array(readFileSync(join(fixtures, 'data-image.svg'))),
    );
    expect(dataImage.svg).toMatch(/<image[^>]+href\s*=\s*["']data:image\/png;base64,/i);
    const rect = '<rect x="1" y="1" width="2" height="2"/>';
    const big = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${rect.repeat(Math.ceil(SVG_UPLOAD_MAX_BYTES / rect.length) + 1)}</svg>`;
    expect(() => sanitizeUploadSvg(new TextEncoder().encode(big))).toThrow(
      'The SVG file is over 2 MB',
    );
    expect(() =>
      sanitizeUploadSvg(new Uint8Array(readFileSync(join(fixtures, 'broken.svg')))),
    ).toThrow('Turboslide can’t read this SVG file');
  });

  it('keeps motion that only moves a shape, and drops every other animation', () => {
    const clean = (inner: string, cleaner = sanitizeUploadSvg) =>
      cleaner(
        new TextEncoder().encode(
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path id="a" d="M0 0h1">${inner}</path></svg>`,
        ),
      );
    const plain =
      '<animate attributeName="d" calcMode="discrete" dur="3.5s" repeatCount="indefinite" values="M0 0h1;M0 0h2"/>';
    expect(clean(plain)).toMatchObject({ svg: expect.stringContaining(plain), removed: [] });
    expect(clean(plain, sanitizeLogoSvg).svg).not.toContain('animate');
    for (const unsafe of [
      '<animate attributeName="href" values="javascript:alert(1)" dur="1s"/>',
      '<animate attributeName="xlink:href" to="https://evil.example" dur="1s"/>',
      '<animate attributeName="onclick" to="alert" dur="1s"/>',
      '<animate attributeName="style" to="x" dur="1s"/>',
      '<animate attributeName="fill" values="url(https://evil.example/x)" dur="1s"/>',
      '<animate attributeName="d" values="url(https://evil.example/x)" dur="1s"/>',
      '<animate attributeName="d" values="M0 0" dur="1s" href="#a"/>',
      '<animate attributeName="d" values="M0 0" dur="1s" begin="a.click"/>',
      '<animate attributeName="d" values="M0 0" dur="1s" onbegin="alert(1)"/>',
      '<animate attributeName="d" values="M0 0" dur="1s"><script>alert(1)</script></animate>',
      '<animate values="M0 0" dur="1s"/>',
      '<set attributeName="d" to="M0 0"/>',
      '<animateTransform attributeName="transform" type="rotate" values="0;9" dur="1s"/>',
      '<animateMotion path="M0 0h9" dur="1s"/>',
    ]) {
      const out = clean(unsafe);
      expect(out.svg, unsafe).not.toMatch(/<(animate|set|script)/i);
      expect(out.removed, unsafe).toHaveLength(1);
    }
  });

  it('keeps every movement of the brand deck’s turning logo', () => {
    const count = (svg: string) => svg.match(/<animate /g)?.length;
    for (const theme of ['light', 'dark']) {
      const bytes = readFileSync(
        join(import.meta.dirname, `../../../../decks/gt-brand/assets/armillary-${theme}.svg`),
      );
      const out = sanitizeUploadSvg(new Uint8Array(bytes));
      expect(count(out.svg)).toBe(34);
      expect(out.svg.match(/ values="[^"]*"/g)).toEqual(
        bytes.toString('utf8').match(/ values="[^"]*"/g),
      );
      expect(out.removed).toEqual([]);
    }
  });

  it('answers the unfinished sentence for a token the PUT cannot verify', async () => {
    const result = await receiveUpload('not-a-token', null);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(403);
      expect(result.sellerReason).toBe('the upload did not finish');
      expect(result.reason).toBe('the upload token is invalid or expired');
    }
    expect(verifyUploadToken('x.y')).toBeNull();
  });
});
