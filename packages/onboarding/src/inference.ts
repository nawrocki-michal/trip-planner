import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Brief, FIELD_IDS, type FieldId, validate } from '@trip-planner/schema';
import { parse } from 'yaml';
import { z } from 'zod';

const InferenceFile = z.strictObject({
  min_share: z.number().min(0).max(1),
  min_count: z.number().int().min(1),
  topics: z.record(
    z.string(),
    z.strictObject({
      field: z.enum(FIELD_IDS as [FieldId, ...FieldId[]]),
      value: z.unknown(),
      question: z.strictObject({ en: z.string() }),
      keywords: z.array(z.string().min(2)),
    }),
  ),
});
type InferenceData = z.infer<typeof InferenceFile>;

let cached: InferenceData | undefined;
function inferenceData(): InferenceData {
  if (!cached) {
    const r = validate(
      InferenceFile,
      parse(readFileSync(join(import.meta.dirname, '../data/inference.yaml'), 'utf8')),
    );
    if (!r.ok) throw new Error(`Invalid data/inference.yaml:\n${r.text}`);
    cached = r.data;
  }
  return cached;
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/ł/g, 'l');

export interface InspirationSignal {
  topic: string;
  count: number;
  total: number;
  field: FieldId;
  value: unknown;
  /** Confirmation question for the model ("I see that…, right?"). */
  question: string;
}

/**
 * What the saved videos say about the trip (onboarding §10). Only signals that would change
 * a field the user has not confirmed yet are returned.
 */
export function inspirationSignals(captions: string[], brief: Pick<Brief, 'fields'>): InspirationSignal[] {
  const d = inferenceData();
  const total = captions.length;
  if (total < d.min_count) return [];
  const folded = captions.map(fold);
  const out: InspirationSignal[] = [];
  for (const [topic, t] of Object.entries(d.topics)) {
    const words = t.keywords.map(fold);
    const count = folded.filter((c) =>
      words.some((w) => new RegExp(`(^|[^a-z0-9])#?${w}`, 'u').test(c)),
    ).length;
    if (count / total < d.min_share) continue;
    const cur = brief.fields[t.field];
    if (cur?.status === 'confirmed') {
      const v = cur.value;
      const already = Array.isArray(t.value)
        ? Array.isArray(v) && (t.value as unknown[]).every((x) => v.includes(x))
        : v === t.value;
      if (already || t.field !== 'trip_types') continue;
    }
    out.push({
      topic,
      count,
      total,
      field: t.field,
      value: t.value,
      question: t.question.en.replace('{count}', String(count)).replace('{total}', String(total)),
    });
  }
  return out;
}
