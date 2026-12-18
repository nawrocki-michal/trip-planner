import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

/**
 * Golden test: the Kronplatz fixture rendered by the app must look like the PoC
 * (docs/poc/kronplatz-2027.html) in every state we can reach with the same clicks.
 */
const POC = `file://${fileURLToPath(new URL('../../../../docs/poc/kronplatz-2027.html', import.meta.url))}`;
const APP = '/t/kronplatz-2027';
const MAX_DIFF_RATIO = 0.003;

async function writePng(path: string, png: PNG): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, PNG.sync.write(png));
  return path;
}

// The PoC loads Barlow from Google Fonts, the app ships @fontsource copies. Their versions
// differ (glyph metrics change line breaks on Linux CI), so the PoC gets the app's files.
const require = createRequire(import.meta.url);
const FONT_CSS = [
  '@fontsource/barlow/400.css',
  '@fontsource/barlow/500.css',
  '@fontsource/barlow/600.css',
  '@fontsource/barlow-condensed/600.css',
  '@fontsource/barlow-condensed/700.css',
].map((id) => require.resolve(id));
const FONT_HOST = 'https://fonts.gstatic.com/fontsource/';

async function localFonts(page: Page) {
  const css = (await Promise.all(FONT_CSS.map((f) => readFile(f, 'utf8'))))
    .join('\n')
    .replace(/url\(\.\/files\//g, `url(${FONT_HOST}`);
  const dirs = [...new Set(FONT_CSS.map((f) => join(dirname(f), 'files')))];
  await page.route('https://fonts.googleapis.com/**', (r) =>
    r.fulfill({ contentType: 'text/css', body: css, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.route(`${FONT_HOST}**`, async (r) => {
    const name = basename(new URL(r.request().url()).pathname);
    for (const dir of dirs) {
      const body = await readFile(join(dir, name)).catch(() => undefined);
      if (body)
        return r.fulfill({
          body,
          contentType: name.endsWith('.woff2') ? 'font/woff2' : 'font/woff',
          headers: { 'access-control-allow-origin': '*' },
        });
    }
    return r.fulfill({ status: 404 });
  });
}

async function prepare(page: Page, scheme: 'light' | 'dark') {
  await localFonts(page);
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date('2026-10-24T10:00:00'));
  // Same pseudo-random sequence in both pages (snow flakes).
  await page.addInitScript(() => {
    let s = 42;
    Math.random = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  });
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '.foot{display:none!important}' });
  // Other code (e.g. the Vite client) may consume Math.random before the scene does:
  // reseed and force both pages to rebuild and redraw the hero from the same sequence.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        let s = 42;
        Math.random = () => {
          s = (s * 16807) % 2147483647;
          return (s - 1) / 2147483646;
        };
        window.dispatchEvent(new Event('resize'));
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      }),
  );
  await page.waitForTimeout(100);
}

type Step = (page: Page) => Promise<void>;
const STATES: Record<string, Step> = {
  'plan-default': async () => {},
  'plan-day17-variant-C': async (p) => {
    await p.locator('.strip .day', { hasText: '17' }).click();
    await p.locator('.seg button', { hasText: 'Lagazuoi' }).click();
  },
  'plan-day19-after': async (p) => {
    await p.locator('.strip .day', { hasText: '19' }).click();
  },
  'plan-day18-warn-B': async (p) => {
    await p.locator('.strip .day', { hasText: '18' }).click();
    await p.locator('.seg button', { hasText: 'Giro' }).click();
  },
  lista: async (p) => {
    await p.locator('.tab', { hasText: 'Checklist' }).click();
    await p.locator('label.check').nth(2).click();
  },
  jedzenie: async (p) => {
    await p.locator('.tab', { hasText: 'Food' }).click();
  },
  info: async (p) => {
    await p.locator('.tab', { hasText: 'Info' }).click();
  },
};

async function shoot(page: Page, url: string, step: Step): Promise<PNG> {
  await page.goto(url);
  await page.waitForSelector('.day[aria-selected="true"]');
  await step(page);
  await settle(page);
  return PNG.sync.read(await page.screenshot({ fullPage: true }));
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, step] of Object.entries(STATES)) {
    test(`${scheme}: ${name} matches the PoC`, async ({ browser }, info) => {
      const ctxA = await browser.newContext({ ...info.project.use });
      const ctxB = await browser.newContext({ ...info.project.use });
      const [pa, pb] = [await ctxA.newPage(), await ctxB.newPage()];
      await prepare(pa, scheme);
      await prepare(pb, scheme);
      const poc = await shoot(pa, POC, step);
      const app = await shoot(pb, `http://localhost:5180${APP}`, step);

      expect({ w: app.width, h: app.height }, 'page size').toEqual({ w: poc.width, h: poc.height });
      const diff = new PNG({ width: poc.width, height: poc.height });
      const bad = pixelmatch(poc.data, app.data, diff.data, poc.width, poc.height, { threshold: 0.1 });
      const ratio = bad / (poc.width * poc.height);
      if (ratio > MAX_DIFF_RATIO) {
        for (const [file, png] of [
          ['poc.png', poc],
          ['app.png', app],
          ['diff.png', diff],
        ] as const)
          await info.attach(file, { path: await writePng(info.outputPath(file), png) });
      }
      expect(ratio, `${bad} px differ`).toBeLessThanOrEqual(MAX_DIFF_RATIO);
      await ctxA.close();
      await ctxB.close();
    });
  }
}

for (const name of ['lizbona-2027', 'neapol-2027', 'makarska-2027', 'tatry-2027']) {
  test(`${name} renders every tab without console errors`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on(
      'console',
      (m) => m.type() === 'error' && !m.text().includes('tiles.openfreemap.org') && errors.push(m.text()),
    );
    await prepare(page, 'light');
    await page.goto(`http://localhost:5180/t/${name}`);
    await page.waitForSelector('.day[aria-selected="true"]');
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
    const tabs = await page.locator('nav .tab').allTextContents();
    for (const tab of tabs.slice(1)) {
      await page.locator('.tab', { hasText: tab }).click();
      await page.screenshot({ path: info.outputPath(`${name}-${tab}.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
  });
}
