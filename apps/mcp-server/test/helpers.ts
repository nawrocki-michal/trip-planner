import { randomUUID } from 'node:crypto';
import { type AddressInfo, createServer } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { MemoryBlobStore } from '@trip-planner/publish';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { Geocoder, GeoQuery, GeoResult } from '../src/geo/geocoder.ts';
import { MemoryRepo } from '../src/store/memory.ts';
import type { Deps } from '../src/tools/common.ts';

export const DEV_TOKEN = 'test-token-0123456789abcdef';

export class FakeGeocoder implements Geocoder {
  readonly provider = 'fake';
  readonly calls: GeoQuery[] = [];
  private readonly places: Record<string, Omit<GeoResult, 'provider' | 'provider_id'>>;
  constructor(places: Record<string, Omit<GeoResult, 'provider' | 'provider_id'>>) {
    this.places = places;
  }
  async search(q: GeoQuery): Promise<GeoResult[]> {
    this.calls.push(q);
    const hit = this.places[q.name];
    return hit ? [{ ...hit, provider: this.provider, provider_id: `fake/${q.name}` }] : [];
  }
}

export async function startServer(
  opts: { geocoder?: Geocoder; fetch?: typeof fetch; env?: Record<string, string> } = {},
) {
  // MCP_URL must name the port before the app starts: ask the OS for a free one first.
  const port = await new Promise<number>((resolve, reject) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const p = (probe.address() as AddressInfo).port;
      probe.close(() => resolve(p));
    });
    probe.on('error', reject);
  });
  const config = loadConfig({
    NODE_ENV: 'test',
    AUTH_MODE: 'dev',
    DEV_TOKEN,
    PORT: String(port),
    MCP_URL: `http://127.0.0.1:${port}/mcp`,
    APP_ORIGIN: 'https://trip-planner.test',
    ...opts.env,
  });
  const blobs = new MemoryBlobStore();
  const repo = new MemoryRepo();
  const deps: Deps = {
    config,
    repo,
    blobs,
    geocoder: opts.geocoder ?? new FakeGeocoder({}),
    fetch: opts.fetch ?? (async () => new Response('offline', { status: 503 })),
    now: () => new Date('2026-10-24T10:00:00Z'),
    newId: () => randomUUID(),
  };
  const app = createApp(deps);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const s = app.listen(port, '127.0.0.1', () => resolve(s));
    s.on('error', reject);
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, deps, blobs, repo, close: () => new Promise<void>((r) => server.close(() => r())) };
}

export async function connect(url: string, token = DEV_TOKEN) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  /** Calls a tool and returns its text and structured result. */
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      content: { type: string; text: string }[];
      structuredContent?: Record<string, unknown>;
      _meta?: Record<string, unknown>;
      isError?: boolean;
    };
    return {
      text: r.content.map((c) => c.text).join('\n'),
      data: r.structuredContent ?? {},
      /** Widget-only part of the result (never shown to the model). */
      meta: r._meta ?? {},
      isError: r.isError === true,
    };
  };
  return { client, call };
}
