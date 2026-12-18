import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  RESOURCE_MIME_TYPE,
  RESOURCE_URI_META_KEY,
  registerAppResource,
} from '@modelcontextprotocol/ext-apps/server';
import { type McpServer, ResourceTemplate } from '@modelcontextprotocol/server';
import type { Deps } from './tools/common.ts';

/** MCP Apps widgets (apps/widgets, built to single HTML files). */
export const WIDGETS = ['questions', 'brief_card', 'places_review', 'places_map'] as const;
export type WidgetName = (typeof WIDGETS)[number];

const WIDGETS_DIR = process.env.WIDGETS_DIR ?? join(import.meta.dirname, '../../widgets/dist');

const versions = new Map<WidgetName, { mtime: number; v: string }>();
/**
 * Content hash of the built widget. It is part of the resource URI, so hosts that cache
 * resources by URI (claude.ai does) load a new build instead of an old copy.
 */
function version(name: WidgetName): string {
  const file = join(WIDGETS_DIR, `${name}.html`);
  try {
    const mtime = statSync(file).mtimeMs;
    const cached = versions.get(name);
    if (cached?.mtime === mtime) return cached.v;
    const v = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10);
    versions.set(name, { mtime, v });
    return v;
  } catch {
    return 'dev';
  }
}

const uri = (name: WidgetName) => `ui://trip-planner/${name}.html?v=${version(name)}`;

/** Tool `_meta` that attaches a widget (both the current and the legacy key). */
export function ui(name: WidgetName) {
  return { ui: { resourceUri: uri(name) }, [RESOURCE_URI_META_KEY]: uri(name) };
}

const MAP_TILES = ['https://tiles.openfreemap.org'];

export function registerWidgets(server: McpServer, deps: Deps): void {
  const appOrigin = new URL(deps.config.APP_ORIGIN).origin;
  const cspFor = (name: WidgetName) => {
    const maps = name === 'places_review' || name === 'places_map';
    // thumbnails of inspirations are served by the trip app origin
    return {
      resourceDomains: [appOrigin, ...(maps ? MAP_TILES : [])],
      connectDomains: maps ? MAP_TILES : [],
    };
  };
  const contents = async (name: WidgetName, requested: string) => {
    let html: string;
    try {
      html = await readFile(join(WIDGETS_DIR, `${name}.html`), 'utf8');
    } catch {
      html = `<!doctype html><meta charset="utf-8"><p>Widget ${name} is not built. Run: pnpm --filter @trip-planner/widgets build</p>`;
    }
    return {
      contents: [
        { uri: requested, mimeType: RESOURCE_MIME_TYPE, text: html, _meta: { ui: { csp: cspFor(name) } } },
      ],
    };
  };
  for (const name of WIDGETS) {
    registerAppResource(
      server,
      `Trip Planner: ${name}`,
      uri(name),
      { description: `Widget ${name}`, _meta: { ui: { csp: cspFor(name), prefersBorder: false } } },
      async () => contents(name, uri(name)),
    );
  }
  // Hosts cache tool lists: a widget URI from an older build (other ?v=, or the old ui://ruszamy/
  // namespace) must still open the current widget instead of "Unable to reach".
  server.registerResource(
    'Trip Planner: widget (any version)',
    new ResourceTemplate('ui://{ns}/{name}.html{?v}', { list: undefined }),
    { mimeType: RESOURCE_MIME_TYPE, description: 'Any build of a Trip Planner widget' },
    async (requested, vars) => {
      const name = String(vars.name) as WidgetName;
      if (!['trip-planner', 'ruszamy'].includes(String(vars.ns)) || !WIDGETS.includes(name))
        throw new Error(`Unknown widget: ${requested.href}`);
      return contents(name, requested.href);
    },
  );
}
