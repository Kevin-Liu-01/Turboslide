import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { checkoutPackagesDir } from './hosting';

const dir = mkdtempSync(join(tmpdir(), 'ts-hosting-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('checkoutPackagesDir', () => {
  it('names the packages folder of the checkout above TURBOSLIDE_ROOT', () => {
    const checkout = join(dir, 'checkout');
    mkdirSync(join(checkout, 'decks', 'templates'), { recursive: true });
    mkdirSync(join(checkout, 'packages', 'theme'), { recursive: true });
    mkdirSync(join(checkout, 'apps', 'studio'), { recursive: true });
    expect(checkoutPackagesDir({ TURBOSLIDE_ROOT: join(checkout, 'apps', 'studio') })).toBe(
      join(checkout, 'packages'),
    );
    expect(checkoutPackagesDir({ TURBOSLIDE_ROOT: checkout })).toBe(join(checkout, 'packages'));
  });

  it('answers null outside a checkout', () => {
    const bare = join(dir, 'bare');
    mkdirSync(bare, { recursive: true });
    expect(checkoutPackagesDir({ TURBOSLIDE_ROOT: bare })).toBeNull();
  });
});
