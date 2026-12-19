import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { connect, startServer } from './helpers.ts';

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  srv = await startServer();
});
afterAll(() => srv.close());

describe('OAuth resource server (Claude requirements)', () => {
  test('unauthenticated request → 401 with resource_metadata in WWW-Authenticate', async () => {
    const res = await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
    const header = res.headers.get('www-authenticate') ?? '';
    expect(header).toMatch(/^Bearer /);
    expect(header).toContain(`resource_metadata="${srv.url}/.well-known/oauth-protected-resource/mcp"`);
  });

  test('wrong token → 401', async () => {
    const res = await fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: { authorization: 'Bearer nope', 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(401);
  });

  test('protected resource metadata names the exact MCP URL', async () => {
    for (const path of [
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-protected-resource',
    ]) {
      const meta = (await (await fetch(`${srv.url}${path}`)).json()) as {
        resource: string;
        authorization_servers: string[];
      };
      expect(meta.resource).toBe(`${srv.url}/mcp`);
      expect(meta.authorization_servers).toHaveLength(1);
    }
  });

  test('a valid token lists the tools, each with a description', async () => {
    const { client } = await connect(srv.url);
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        'add_inspiration',
        'confirm_places',
        'export_plan',
        'get_next_questions',
        'get_planning_context',
        'list_places',
        'list_trips',
        'preview_app',
        'propose_places',
        'publish_app',
        'save_itinerary',
        'save_module',
        'show_brief',
        'start_trip',
        'trip_progress',
        'update_brief',
        'update_day',
      ].sort(),
    );
    for (const t of tools) expect(t.description?.length).toBeGreaterThan(40);
    const start = tools.find((t) => t.name === 'start_trip')!;
    // One window for the whole flow: only the interview opens the form, the plan tools do not
    // (each widget is a new window in the chat). Places widgets come from pasted TikToks.
    const withWidget = tools
      .filter((t) => (t._meta?.ui as { resourceUri?: string } | undefined)?.resourceUri)
      .map((t) => t.name)
      .sort();
    expect(withWidget).toEqual(
      [
        'get_next_questions',
        'list_places',
        'propose_places',
        'show_brief',
        'start_trip',
        'update_brief',
      ].sort(),
    );
    const progress = tools.find((t) => t.name === 'trip_progress')!;
    expect(progress._meta?.ui).toEqual({ visibility: ['app'] });
    // Versioned by content hash, so hosts never show an old build from their cache.
    const resourceUri = (start._meta!.ui as { resourceUri: string }).resourceUri;
    expect(resourceUri).toMatch(/^ui:\/\/trip-planner\/questions\.html\?v=([0-9a-f]{10}|dev)$/);
    const { contents } = await client.readResource({ uri: resourceUri });
    expect(contents[0]!.uri).toBe(resourceUri);
    // Hosts cache tool lists: an older build or the old namespace still opens the current widget.
    for (const stale of [
      'ui://trip-planner/questions.html?v=0000000000',
      'ui://ruszamy/questions.html?v=abc',
    ]) {
      const r = await client.readResource({ uri: stale });
      expect((r.contents[0] as { text: string }).text).toBe((contents[0] as { text: string }).text);
    }
    await client.close();
  });

  test('trips are private to their owner', async () => {
    const { call } = await connect(srv.url);
    const r = await call('show_brief', { trip_id: '00000000-0000-4000-8000-000000000000' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('not found');
  });
});
