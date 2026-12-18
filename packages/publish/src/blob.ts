/**
 * Global fetch called as a plain function. Cloudflare Workers throw "Illegal invocation"
 * when `fetch` is stored on an object and called as `this.fetchImpl(...)`.
 */
export const callFetch: typeof fetch = (input, init) => fetch(input, init);

export type Bytes = Uint8Array<ArrayBuffer>;

/** Object storage for published trips. Keys look like "trips/{slug}/trip.json". */
export interface BlobReader {
  get(key: string): Promise<{ body: Bytes; contentType: string } | null>;
}

export interface BlobStore extends BlobReader {
  put(key: string, body: Bytes | string, contentType: string): Promise<void>;
}

export const keys = {
  current: (slug: string) => `trips/${slug}/trip.json`,
  meta: (slug: string) => `trips/${slug}/meta.json`,
  og: (slug: string) => `trips/${slug}/og.png`,
  icon: (slug: string, size: 192 | 512) => `trips/${slug}/icon-${size}.png`,
};

const enc = new TextEncoder();
export const toBytes = (b: Bytes | string): Bytes => (typeof b === 'string' ? enc.encode(b) : b);

export class MemoryBlobStore implements BlobStore {
  readonly items = new Map<string, { body: Bytes; contentType: string }>();
  async get(key: string) {
    return this.items.get(key) ?? null;
  }
  async put(key: string, body: Bytes | string, contentType: string) {
    this.items.set(key, { body: toBytes(body), contentType });
  }
}

/** Reads objects over HTTP from a public bucket (used by the edge function). */
export class HttpBlobReader implements BlobReader {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  constructor(baseUrl: string, fetchImpl: typeof fetch = callFetch) {
    this.baseUrl = baseUrl;
    this.fetchImpl = fetchImpl;
  }
  async get(key: string) {
    const res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, '')}/${key}`);
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`storage ${res.status} for ${key}`);
    return {
      body: new Uint8Array(await res.arrayBuffer()),
      contentType: res.headers.get('content-type') ?? 'application/octet-stream',
    };
  }
}

/**
 * Supabase Storage (S3-compatible bucket, REST API). Reads go through the public URL,
 * writes need the service role key and only happen on the server.
 */
export class SupabaseBlobStore implements BlobStore {
  private readonly reader: HttpBlobReader;
  private readonly projectUrl: string;
  private readonly bucket: string;
  private readonly serviceKey: string;
  private readonly fetchImpl: typeof fetch;
  constructor(projectUrl: string, bucket: string, serviceKey: string, fetchImpl: typeof fetch = callFetch) {
    this.projectUrl = projectUrl;
    this.bucket = bucket;
    this.serviceKey = serviceKey;
    this.fetchImpl = fetchImpl;
    this.reader = new HttpBlobReader(`${projectUrl}/storage/v1/object/public/${bucket}`, fetchImpl);
  }
  get(key: string) {
    return this.reader.get(key);
  }
  async put(key: string, body: Bytes | string, contentType: string) {
    const res = await this.fetchImpl(`${this.projectUrl}/storage/v1/object/${this.bucket}/${key}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.serviceKey}`,
        'content-type': contentType,
        'x-upsert': 'true',
        'cache-control':
          key.endsWith('/trip.json') || key.endsWith('meta.json') ? 'max-age=60' : 'max-age=31536000',
      },
      body: toBytes(body),
    });
    if (!res.ok) throw new Error(`storage upload ${res.status}: ${await res.text()}`);
  }
}
