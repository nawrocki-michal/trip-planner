import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** One self-contained HTML file per widget (MCP Apps resources cannot load our assets). */
const widget = process.env.WIDGET;
if (!widget) throw new Error('Set WIDGET=<name> (see build.ts)');

// Only the places widgets show a map; the embedded trip app works without it.
const withoutMap = widget !== 'places_review' && widget !== 'places_map';

export default defineConfig({
  root: 'src',
  plugins: [viteSingleFile()],
  resolve: {
    alias: withoutMap
      ? [
          {
            find: 'maplibre-gl/dist/maplibre-gl.css',
            replacement: new URL('./src/no-map.css', import.meta.url).pathname,
          },
          { find: /^maplibre-gl$/, replacement: new URL('./src/no-map.ts', import.meta.url).pathname },
        ]
      : [],
  },
  build: {
    outDir: '../dist',
    emptyOutDir: false,
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    rollupOptions: { input: `src/${widget}.html` },
  },
});
