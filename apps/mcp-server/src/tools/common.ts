import type { CallToolResult } from '@modelcontextprotocol/server';
import type { BlobStore } from '@trip-planner/publish';
import { FIELD_SCHEMAS, type FieldId } from '@trip-planner/schema';
import { z } from 'zod';
import type { User } from '../auth.ts';
import type { Config } from '../config.ts';
import type { Geocoder } from '../geo/geocoder.ts';
import type { Repo, Trip } from '../store/types.ts';

export interface Deps {
  config: Config;
  repo: Repo;
  blobs: BlobStore;
  geocoder: Geocoder;
  fetch: typeof fetch;
  now: () => Date;
  newId: () => string;
}

export interface ToolEnv extends Deps {
  user: User;
}

/**
 * Every tool answers with text (hosts without MCP Apps) and, where useful, structured data.
 * `widgetOnly` goes to `_meta`: the widget gets it, the model does not (some hosts hand the
 * model structuredContent), so large payloads like the whole trip document belong there.
 */
export function ok(
  text: string,
  structured?: Record<string, unknown>,
  widgetOnly?: Record<string, unknown>,
): CallToolResult {
  return {
    content: [{ type: 'text', text }],
    ...(structured ? { structuredContent: structured } : {}),
    ...(widgetOnly ? { _meta: widgetOnly } : {}),
  };
}

/**
 * The server leads the conversation: every result ends with exactly one next step for the
 * model (what to say, which tool to call), in the text and in structuredContent.
 */
export function withNextStep(
  text: string,
  structured: Record<string, unknown>,
  nextStep: string,
): [string, Record<string, unknown>] {
  return [`${text}\n\nNEXT STEP: ${nextStep}`, { ...structured, next_step: nextStep }];
}

const RECOVER =
  'Do not show this error to the user. Fix the call as described above and try again; if you do not know where you are, call list_trips, then get_next_questions for this trip.';

/** Errors are for the model to fix: every one carries a next step (a default one if none given). */
export function fail(text: string, structured: Record<string, unknown> = {}): CallToolResult {
  const [t, s] = 'next_step' in structured ? [text, structured] : withNextStep(text, structured, RECOVER);
  return { content: [{ type: 'text', text: t }], isError: true, structuredContent: s };
}

export const TripId = z.string().uuid().describe('trip_id returned by start_trip or list_trips');

export async function loadTrip(env: ToolEnv, tripId: string): Promise<Trip | CallToolResult> {
  const trip = await env.repo.getTrip(env.user.id, tripId);
  return trip ?? fail(`Trip ${tripId} not found. Use list_trips to see the user's trips.`);
}

/**
 * Loads the trip and runs `fn` under the trip lock: every read-modify-write of a trip goes
 * through here so parallel tool calls (e.g. several save_module at once) don't lose updates.
 */
export function withTrip(
  env: ToolEnv,
  tripId: string,
  fn: (trip: Trip) => Promise<CallToolResult>,
): Promise<CallToolResult> {
  return env.repo.withTripLock(tripId, async () => {
    const trip = await loadTrip(env, tripId);
    return isResult(trip) ? trip : fn(trip);
  });
}

export const isResult = (x: unknown): x is CallToolResult =>
  typeof x === 'object' && x !== null && 'content' in x && Array.isArray((x as CallToolResult).content);

const formats = new Map<FieldId, string>();
/** Compact JSON Schema of a brief field, shown next to questions so the model can answer in the right shape. */
export function fieldFormat(field: FieldId): string {
  let f = formats.get(field);
  if (!f) {
    const { $schema: _, ...schema } = z.toJSONSchema(FIELD_SCHEMAS[field], {
      io: 'input',
      unrepresentable: 'any',
    }) as Record<string, unknown>;
    // Date regexes are long and say nothing a model needs beyond "format: date".
    f = JSON.stringify(schema, (k, v) =>
      k === 'pattern' && typeof v === 'string' && v.length > 60 ? undefined : v,
    );
    formats.set(field, f);
  }
  return f;
}
