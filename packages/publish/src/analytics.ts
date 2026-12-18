import { callFetch } from './blob.ts';
import { isSlug } from './slug.ts';

/**
 * Cookieless analytics (no identifiers on the device): a visitor is a hash of IP + user
 * agent + trip salted with HMAC(secret, day). The salt changes every day and is never
 * stored, so the same person is only linkable within one day and one trip. Raw IPs are
 * never stored.
 */
export const EVENT_KINDS = ['open', 'cta_click', 'install', 'landing'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export interface TripEvent {
  slug: string;
  kind: EventKind;
  placement?: string;
  /** The author's own opens are flagged by the client and excluded from recipient counts. */
  author: boolean;
  visitor: string;
  day: string;
}

export interface EventSink {
  record(e: TripEvent): Promise<void>;
}

export class MemoryEventSink implements EventSink {
  readonly events: TripEvent[] = [];
  async record(e: TripEvent) {
    this.events.push(e);
  }
}

/** Inserts into the `events` table through Supabase's REST API (works on the edge). */
export class SupabaseEventSink implements EventSink {
  private readonly projectUrl: string;
  private readonly serviceKey: string;
  private readonly fetchImpl: typeof fetch;
  constructor(projectUrl: string, serviceKey: string, fetchImpl: typeof fetch = callFetch) {
    this.projectUrl = projectUrl;
    this.serviceKey = serviceKey;
    this.fetchImpl = fetchImpl;
  }
  async record(e: TripEvent) {
    const res = await this.fetchImpl(`${this.projectUrl}/rest/v1/events`, {
      method: 'POST',
      headers: {
        apikey: this.serviceKey,
        authorization: `Bearer ${this.serviceKey}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify({
        trip_slug: e.slug,
        kind: e.kind,
        placement: e.placement ?? null,
        author: e.author,
        visitor: e.visitor,
        day: e.day,
      }),
    });
    if (!res.ok) throw new Error(`events insert ${res.status}`);
  }
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Today's salt: HMAC(secret, day). Never stored; yesterday's hashes cannot be linked to today's. */
async function dailySalt(secret: string, day: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(day));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function visitorHash(
  secret: string,
  day: string,
  ip: string,
  ua: string,
  slug: string,
): Promise<string> {
  if (secret.length < 16) throw new Error('analytics secret must have at least 16 characters');
  return (await sha256Hex(`${await dailySalt(secret, day)}|${ip}|${ua}|${slug}`)).slice(0, 24);
}

const BOT_RE =
  /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord|embedly|headless/i;

export interface BeaconInput {
  body: unknown;
  ip: string;
  userAgent: string;
  now: Date;
  secret: string;
}

/** Validates a beacon payload; returns null for junk and for bots (link previews). */
export async function parseBeacon(input: BeaconInput): Promise<TripEvent | null> {
  const b = input.body as { t?: unknown; e?: unknown; p?: unknown; a?: unknown } | null;
  if (!b || typeof b.t !== 'string' || !isSlug(b.t)) return null;
  if (typeof b.e !== 'string' || !(EVENT_KINDS as readonly string[]).includes(b.e)) return null;
  if (BOT_RE.test(input.userAgent)) return null;
  const placement = typeof b.p === 'string' && /^[a-z_]{1,24}$/.test(b.p) ? b.p : undefined;
  const day = input.now.toISOString().slice(0, 10);
  return {
    slug: b.t,
    kind: b.e as EventKind,
    ...(placement ? { placement } : {}),
    author: b.a === true,
    visitor: await visitorHash(input.secret, day, input.ip, input.userAgent, b.t),
    day,
  };
}
