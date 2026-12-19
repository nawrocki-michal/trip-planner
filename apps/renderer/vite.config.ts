import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { type EdgeEnv, handleRequest } from '@trip-planner/publish';
import { FsBlobStore, JsonlEventSink } from '@trip-planner/publish/node';
import { defineConfig, type Plugin } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const shellPath = fileURLToPath(new URL('./trip.html', import.meta.url));

/**
 * Dev server = local "edge": trips published with the CLI or the MCP server
 * (.data/blobs) go through the same handler as production; fixtures are served
 * directly as /t/{fixture-name} for quick work on the renderer.
 */
function tripRoutes(): Plugin {
  return {
    name: 'trip-planner-trips',
    configureServer(server) {
      const env: EdgeEnv = {
        blobs: new FsBlobStore(`${root}.data/blobs`),
        shell: async () => server.transformIndexHtml('/t/', await readFile(shellPath, 'utf8')),
        events: new JsonlEventSink(`${root}.data/events.jsonl`),
        secret: 'dev-server-secret-only',
      };
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '/';
        if (!url.startsWith('/t/') && !url.startsWith('/m/') && url !== '/api/e') return next();
        try {
          const fixture = /^\/t\/([a-z0-9-]+)(\/trip\.json)?\/?(\?.*)?$/.exec(url);
          if (fixture && !(await env.blobs.get(`trips/${fixture[1]}/meta.json`))) {
            const file = `${root}fixtures/${fixture[1]}.trip.json`;
            const body = fixture[2] ? await readFile(file) : await env.shell();
            res.setHeader('content-type', fixture[2] ? 'application/json' : 'text/html');
            res.end(body);
            return;
          }
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          // Behind a tunnel the public scheme is https; og:image and canonical URLs need it.
          const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
          const request = new Request(`${proto}://${req.headers.host}${url}`, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
          });
          const response = await handleRequest(request, env);
          if (!response) return next();
          res.statusCode = response.status;
          response.headers.forEach((v, k) => {
            // Dev only: Vite injects CSS as <style> tags, which the production CSP (style-src 'self')
            // blocks. Production serves built CSS files, so the policy there stays strict.
            res.setHeader(
              k,
              k === 'content-security-policy'
                ? v.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
                : v,
            );
          });
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
            res.statusCode = 404;
            res.end('not found');
          } else next(err);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [tripRoutes()],
  appType: 'mpa',
  // trycloudflare.com: quick tunnels used to open trip apps from Claude on a phone (docs/deploy.md)
  server: { port: 5173, allowedHosts: ['.trycloudflare.com'] },
  build: {
    target: 'es2022',
    sourcemap: true,
    // maplibre-gl (~1 MB) is a lazy chunk loaded only by the map tab
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        trip: shellPath,
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        terms: fileURLToPath(new URL('./terms.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./privacy.html', import.meta.url)),
      },
    },
  },
});
