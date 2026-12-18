import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpBlobReader, SupabaseBlobStore, SupabaseEventSink } from '../src/index.ts';

/**
 * Cloudflare Workers throw "Illegal invocation" when the global fetch is called with
 * another `this` (e.g. stored as a field and called as this.fetchImpl()). This happened
 * in the first deployment; the default fetch of the edge classes must be a plain call.
 */
function workersLikeFetch() {
  return vi.fn(function (this: unknown) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    return Promise.resolve(new Response('{}', { status: 200 }));
  });
}

describe('default fetch works under the Workers `this` rule', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('blob reader, blob store and event sink', async () => {
    const f = workersLikeFetch();
    vi.stubGlobal('fetch', f);
    await expect(
      new HttpBlobReader('https://x.supabase.co/b').get('trips/a/meta.json'),
    ).resolves.not.toBeNull();
    await new SupabaseBlobStore('https://x.supabase.co', 'trips', 'k').put('a', 'b', 'text/plain');
    await new SupabaseEventSink('https://x.supabase.co', 'k').record({
      slug: 'abcd',
      kind: 'open',
      author: false,
      visitor: 'v',
      day: '2026-12-18',
    });
    expect(f).toHaveBeenCalledTimes(3);
  });
});
