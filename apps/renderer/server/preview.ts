/**
 * Production-like local server: the built renderer (dist/) plus the same edge handler
 * Cloudflare runs, reading trips published to .data/blobs. Used for PWA/offline tests.
 *   pnpm --filter @trip-planner/renderer build && pnpm --filter @trip-planner/renderer serve
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { handleRequest, SECURITY_HEADERS } from '@trip-planner/publish';
import { FsBlobStore, JsonlEventSink } from '@trip-planner/publish/node';

const root = resolve(import.meta.dirname, '../../..');
const dist = resolve(import.meta.dirname, '../dist');
const port = Number(process.env.PORT ?? 4173);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.map': 'application/json',
};

const env = {
  blobs: new FsBlobStore(process.env.BLOB_DIR ?? join(root, '.data/blobs')),
  shell: () => readFile(join(dist, 'trip.html'), 'utf8'),
  events: new JsonlEventSink(join(root, '.data/events.jsonl')),
  secret: 'local-preview-secret-only',
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const response = await handleRequest(
      new Request(url, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      }),
      env,
    );
    if (response) {
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    // Clean URLs like Cloudflare Pages: /terms → terms.html
    const file =
      url.pathname === '/' ? 'index.html' : extname(url.pathname) ? url.pathname : `${url.pathname}.html`;
    const path = normalize(join(dist, file));
    if (!path.startsWith(dist + sep)) throw Object.assign(new Error('bad path'), { code: 'ENOENT' });
    const body = await readFile(path);
    // Same headers as public/_headers on Cloudflare Pages.
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
    });
    res.end(body);
  } catch (err) {
    res.writeHead((err as NodeJS.ErrnoException).code === 'ENOENT' ? 404 : 500);
    res.end();
  }
}).listen(port, () => console.log(`Trip apps on http://localhost:${port}/t/<slug>`));
