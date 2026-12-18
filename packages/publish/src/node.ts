import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { EventSink, TripEvent } from './analytics.ts';
import type { Bytes } from './blob.ts';
import { type BlobStore, toBytes } from './blob.ts';

const TYPES: Record<string, string> = {
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** Local storage on disk (development and the internal CLI). */
export class FsBlobStore implements BlobStore {
  private readonly root: string;
  constructor(root: string) {
    this.root = root;
  }
  async get(key: string) {
    try {
      const body = new Uint8Array(await readFile(join(this.root, key)));
      return { body, contentType: TYPES[key.slice(key.lastIndexOf('.'))] ?? 'application/octet-stream' };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }
  async put(key: string, body: Bytes | string) {
    const path = join(this.root, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, toBytes(body));
  }
}

export class JsonlEventSink implements EventSink {
  private readonly path: string;
  constructor(path: string) {
    this.path = path;
  }
  async record(e: TripEvent) {
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, `${JSON.stringify(e)}\n`);
  }
}
