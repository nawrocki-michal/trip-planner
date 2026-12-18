import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import kronplatz from '../../../fixtures/kronplatz-2027.trip.json' with { type: 'json' };
import {
  CONTENT_SECURITY_POLICY,
  createSlug,
  type EdgeEnv,
  escapeHtml,
  handleRequest,
  injectShell,
  isSlug,
  kebab,
  keys,
  MemoryBlobStore,
  MemoryEventSink,
  parseBeacon,
  publishTrip,
  scriptJson,
} from '../src/index.ts';

const SHELL =
  '<!doctype html><html><head><title>Trip Planner</title>\n<!--trip-head--></head><body><div id="app"></div><!--trip-data--></body></html>';

function env(
  store = new MemoryBlobStore(),
  events = new MemoryEventSink(),
): EdgeEnv & { events: MemoryEventSink } {
  return { blobs: store, shell: async () => SHELL, events, secret: 'test-secret-0123456789' };
}

describe('slug', () => {
  test('readable prefix + unguessable suffix', () => {
    const s = createSlug('Kraków & Zakopane 2027!');
    expect(s).toMatch(/^krakow-zakopane-2027-[a-z2-9]{10}$/);
    expect(isSlug(s)).toBe(true);
    expect(createSlug('Kraków & Zakopane 2027!')).not.toBe(s);
    expect(kebab('Łódź – Śnieżka')).toBe('lodz-sniezka');
  });
});

describe('publish', () => {
  test('versions accumulate under one slug', async () => {
    const store = new MemoryBlobStore();
    const first = await publishTrip({ doc: kronplatz, store, now: new Date('2026-10-24T10:00:00Z') });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = await publishTrip({ doc: kronplatz, store, slug: first.slug });
    expect(second.ok && second.version).toBe(2);
    // Only the current version is public; history lives in the server's database.
    expect([...store.items.keys()].some((k) => /\/v\d+\//.test(k))).toBe(false);
    const third = await publishTrip({ doc: kronplatz, store, slug: first.slug, version: 7 });
    expect(third.ok && third.version).toBe(7);
    const current = JSON.parse(new TextDecoder().decode(store.items.get(keys.current(first.slug))!.body));
    expect(current.meta.updated_at).toBeDefined();
  });

  test('invalid documents are not published', async () => {
    const store = new MemoryBlobStore();
    const res = await publishTrip({ doc: { ...kronplatz, days: [] }, store });
    expect(res.ok).toBe(false);
    expect(store.items.size).toBe(0);
  });
});

describe('edge', () => {
  test('trip page has OG tags and inlined data, safely escaped', async () => {
    const e = env();
    const evil = structuredClone(kronplatz);
    evil.meta.title = '"><script>x</script>';
    evil.meta.subtitle = '</script><script>alert(1)</script>';
    const res = await publishTrip({ doc: evil, store: e.blobs as MemoryBlobStore });
    if (!res.ok) throw new Error(res.text);
    const r = (await handleRequest(new Request(`https://trip-planner.example/t/${res.slug}`), e))!;
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain('<meta property="og:image" content="https://trip-planner.example/t/');
    expect(html).toContain(`/og.png?v=1`);
    expect(html).toContain('<link rel="manifest"');
    expect(html).not.toContain('<script>x</script>');
    expect(html).not.toContain('</script><script>alert(1)');
    expect(html.match(/<title>/g)).toHaveLength(1);
    const data = /<script type="application\/json" id="trip-data">(.*?)<\/script>/s.exec(html)![1]!;
    expect(JSON.parse(data).meta.subtitle).toBe('</script><script>alert(1)</script>');
  });

  test('trip pages and 404s carry a strict Content-Security-Policy', async () => {
    const e = env();
    const res = await publishTrip({ doc: kronplatz, store: e.blobs as MemoryBlobStore });
    if (!res.ok) throw new Error(res.text);
    for (const path of [`/t/${res.slug}`, '/t/no-such-trip-here']) {
      const r = (await handleRequest(new Request(`https://x.dev${path}`), e))!;
      expect(r.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
      expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    }
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe-inline');
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe-eval');
  });

  test('static pages on Cloudflare Pages get the same policy (_headers)', () => {
    const headers = readFileSync(new URL('../../../apps/renderer/public/_headers', import.meta.url), 'utf8');
    expect(headers).toContain(`Content-Security-Policy: ${CONTENT_SECURITY_POLICY}\n`);
  });

  test('replacement patterns in trip text are kept literally', async () => {
    const e = env();
    const doc = structuredClone(kronplatz);
    doc.meta.subtitle = "Prices in $ and $' and $& – unchanged";
    const res = await publishTrip({ doc, store: e.blobs as MemoryBlobStore });
    if (!res.ok) throw new Error(res.text);
    const html = await (await handleRequest(new Request(`https://x.dev/t/${res.slug}`), e))!.text();
    const data = /<script type="application\/json" id="trip-data">(.*?)<\/script>/s.exec(html)![1]!;
    expect(JSON.parse(data).meta.subtitle).toBe("Prices in $ and $' and $& – unchanged");
    expect(html).toContain('content="Prices in $ and $&#39; and $&#38; – unchanged"');
  });

  test('manifest, trip.json and 404s', async () => {
    const e = env();
    const res = await publishTrip({ doc: kronplatz, store: e.blobs as MemoryBlobStore });
    if (!res.ok) throw new Error(res.text);
    const man = await (await handleRequest(
      new Request(`https://x.dev/t/${res.slug}/manifest.webmanifest`),
      e,
    ))!.json();
    expect(man).toMatchObject({ name: 'Kronplatz 2027', scope: `/t/${res.slug}`, display: 'standalone' });
    const doc = (await (await handleRequest(
      new Request(`https://x.dev/t/${res.slug}/trip.json`),
      e,
    ))!.json()) as {
      meta: { title: string };
    };
    expect(doc.meta.title).toBe('Kronplatz 2027');
    const missing = (await handleRequest(new Request('https://x.dev/t/nope-nope-nope'), e))!;
    expect(missing.status).toBe(404);
    expect(await handleRequest(new Request('https://x.dev/assets/app.js'), e)).toBeNull();
  });

  test('media thumbnails are served from storage', async () => {
    const e = env();
    const id = '0b6f3c1e-1111-4222-8333-444455556666';
    await (e.blobs as MemoryBlobStore).put(`media/${id}.jpg`, new Uint8Array([1, 2, 3]), 'image/jpeg');
    const r = (await handleRequest(new Request(`https://x.dev/m/${id}.jpg`), e))!;
    expect(r.headers.get('content-type')).toBe('image/jpeg');
    expect(await handleRequest(new Request('https://x.dev/m/../../etc.jpg'), e)).toBeNull();
  });

  test('beacons are hashed, bots, junk and unknown trips are ignored', async () => {
    const e = env();
    await publishTrip({
      doc: kronplatz,
      store: e.blobs as MemoryBlobStore,
      slug: 'kronplatz-2027-abcdefghjk',
    });
    const post = (body: unknown, ua = 'Mozilla/5.0 (iPhone)') =>
      handleRequest(
        new Request('https://x.dev/api/e', {
          method: 'POST',
          body: JSON.stringify(body),
          headers: { 'user-agent': ua, 'cf-connecting-ip': '203.0.113.7' },
        }),
        e,
      );
    expect((await post({ t: 'kronplatz-2027-abcdefghjk', e: 'open' }))!.status).toBe(204);
    await post({ t: 'kronplatz-2027-abcdefghjk', e: 'open' }, 'WhatsApp/2.23');
    await post({ t: '../etc', e: 'open' });
    await post({ t: 'kronplatz-2027-abcdefghjk', e: 'drop_table' });
    await post({ t: 'not-published-trip', e: 'open' });
    expect(e.events.events).toHaveLength(1);
    const ev = e.events.events[0]!;
    expect(ev.visitor).toMatch(/^[0-9a-f]{24}$/);
    expect(JSON.stringify(ev)).not.toContain('203.0.113.7');
  });

  test('visitor hash rotates daily', async () => {
    const base = {
      body: { t: 'trip-abcdefghjk', e: 'open' },
      ip: '1.2.3.4',
      userAgent: 'x',
      secret: 'beacon-secret-0123456789',
    };
    const a = await parseBeacon({ ...base, now: new Date('2027-01-01T10:00:00Z') });
    const b = await parseBeacon({ ...base, now: new Date('2027-01-01T22:00:00Z') });
    const c = await parseBeacon({ ...base, now: new Date('2027-01-02T10:00:00Z') });
    expect(a!.visitor).toBe(b!.visitor);
    expect(a!.visitor).not.toBe(c!.visitor);
  });
});

test('escaping helpers', () => {
  expect(escapeHtml(`<a href="x">'&`)).toBe('&#60;a href=&#34;x&#34;&#62;&#39;&#38;');
  expect(scriptJson({ a: '</script>' })).toBe('{"a":"\\u003c/script\\u003e"}');
  expect(injectShell(SHELL, { data: { x: 1 } })).toContain('id="trip-data">{"x":1}</script>');
});
