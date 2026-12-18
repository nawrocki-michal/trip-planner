import { describe, expect, test } from 'vitest';
import { renderIcon, renderOgImage } from '../src/og.ts';

const meta = {
  slug: 'kronplatz-2027-abcdefghjk',
  version: 1,
  title: 'Kronplatz 2027',
  subtitle: '13–20 lutego · 4 osoby · autem z Poznania',
  dates: { start: '2027-02-13', end: '2027-02-20' },
  palette: 'rose' as const,
  scene: 'mountains' as const,
  published_at: '2026-10-24T10:00:00.000Z',
};

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47];
const size = (png: Uint8Array) => {
  const v = new DataView(png.buffer, png.byteOffset);
  return [v.getUint32(16), v.getUint32(20)];
};

describe('images', () => {
  test('OG image is a 1200×630 PNG small enough for messengers', async () => {
    for (const scene of ['mountains', 'sea', 'city'] as const) {
      const png = await renderOgImage({ ...meta, scene });
      expect([...png.slice(0, 4)]).toEqual(PNG_SIG);
      expect(size(png)).toEqual([1200, 630]);
      expect(png.byteLength).toBeLessThan(300_000);
    }
  }, 30_000);

  test('icons have the requested size', async () => {
    expect(size(await renderIcon(meta, 192))).toEqual([192, 192]);
    expect(size(await renderIcon(meta, 512))).toEqual([512, 512]);
  }, 30_000);
});
