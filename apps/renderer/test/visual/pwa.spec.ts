import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';
import { PWA_SLUG } from '../../playwright.config.ts';

const BASE = `http://localhost:4180/t/${PWA_SLUG}`;

test('link preview: Open Graph tags and a 1200×630 image', async ({ request }) => {
  const html = await (await request.get(BASE, { headers: { 'user-agent': 'WhatsApp/2.24' } })).text();
  const og = (p: string) => new RegExp(`<meta property="og:${p}" content="([^"]+)"`).exec(html)?.[1];
  expect(og('title')).toBe('Kronplatz 2027');
  expect(og('description')).toBe('13–20 February · 4 people · by car from Poznań');
  const img = await request.get(og('image')!);
  expect(img.headers()['content-type']).toBe('image/png');
  const png = PNG.sync.read(await img.body());
  expect([png.width, png.height]).toEqual([1200, 630]);
});

test('installable: manifest with icons, scoped to the trip', async ({ request }) => {
  const man = await (await request.get(`${BASE}/manifest.webmanifest`)).json();
  expect(man).toMatchObject({ name: 'Kronplatz 2027', display: 'standalone', scope: `/t/${PWA_SLUG}` });
  for (const icon of man.icons)
    expect((await request.get(`http://localhost:4180${icon.src}`)).ok()).toBe(true);
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto(BASE);
  await expect(page.locator('h1')).toHaveText('Kronplatz 2027');
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.active) return false;
    const cache = await caches.open('trip-planner-v1');
    const keys = (await cache.keys()).map((r) => new URL(r.url).pathname);
    return keys.some((k) => k.startsWith('/t/')) && keys.some((k) => k.endsWith('.js'));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('h1')).toHaveText('Kronplatz 2027');
  await page.locator('.tab', { hasText: 'Info' }).click();
  await expect(page.locator('#v-info h2')).toHaveText('Rules and info');
});

test('opens are counted, the author is flagged', async ({ page }) => {
  const log = fileURLToPath(new URL('../../../../.data/events.jsonl', import.meta.url));
  const authorOpens = async () =>
    (await readFile(log, 'utf8').catch(() => ''))
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l))
      .filter((e) => e.slug === PWA_SLUG && e.kind === 'open' && e.author).length;
  const before = await authorOpens();
  await page.goto(`${BASE}?a=1`);
  await expect(page.locator('h1')).toBeVisible();
  await expect.poll(authorOpens).toBe(before + 1);
  expect(page.url()).toBe(BASE);
});

test('landing: demo and GitHub links, six examples, legal pages', async ({ page }, info) => {
  await page.goto('http://localhost:4180/');
  await expect(page.locator('h1')).toHaveText('Trip Planner');
  await page.screenshot({ path: info.outputPath('landing.png'), fullPage: true });
  await expect(page.getByRole('link', { name: 'See a live demo trip' })).toHaveAttribute(
    'href',
    '/t/kronplatz-2027-przyklad',
  );
  await expect(page.getByRole('link', { name: 'View on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/nawrocki-michal/trip-planner',
  );
  const examples = await page.locator('a.example').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(examples).toHaveLength(6);
  for (const href of examples) {
    const res = await page.request.get(`http://localhost:4180${href}`);
    expect(res.status(), href!).toBe(200);
  }
  for (const p of ['/terms', '/privacy']) {
    await page.goto(`http://localhost:4180${p}`);
    await expect(page.locator('h1')).toBeVisible();
    // No draft placeholders on public pages.
    expect(await page.locator('main').textContent()).not.toMatch(/\[[^\]]*\]|example\.com|draft/i);
  }
});

test('Content-Security-Policy: no violations on the landing, legal pages and every trip tab', async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { cspViolations: string[] }).cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { cspViolations: string[] }).cspViolations.push(
        `${e.violatedDirective} ${e.blockedURI}`,
      ),
    );
  });
  const violations = () =>
    page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations);
  for (const p of ['/', '/terms', '/privacy']) {
    const res = await page.goto(`http://localhost:4180${p}`);
    expect(res?.headers()['content-security-policy']).toContain("default-src 'self'");
    await expect(page.locator('h1')).toBeVisible();
    expect(await violations(), p).toEqual([]);
  }
  const res = await page.goto(BASE);
  expect(res?.headers()['content-security-policy']).toContain("style-src 'self'");
  await expect(page.locator('h1')).toHaveText('Kronplatz 2027');
  // The theme is applied although inline styles are not allowed.
  expect(
    await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--accent').trim()),
  ).not.toBe('');
  for (const tab of await page.locator('.tab').all()) {
    await tab.click();
    expect(await violations()).toEqual([]);
  }
});
