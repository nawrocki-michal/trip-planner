import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIELD_IDS, FIELD_SCHEMAS, type FieldId, validate } from '@trip-planner/schema';
import { parse } from 'yaml';
import { z } from 'zod';
import { type Condition, ConditionSchema } from './conditions.ts';

/** Schemas for the YAML data, so a typo in data fails loudly at startup (and in CI). */

const Localized = z.strictObject({ en: z.string().min(1) });
const FieldIdSchema = z.enum(FIELD_IDS as [FieldId, ...FieldId[]]);

export const QuestionSchema = z.strictObject({
  id: z.string().regex(/^(R\d+[a-z]?|T-[A-Z]+-\d+|O\d+|S\d+|M\d+)$/),
  group: z.enum(['core', 'logistics', 'branch', 'needs', 'have', 'style']),
  fields: z.array(FieldIdSchema).min(1),
  required: z.boolean().default(false),
  when: ConditionSchema.optional(),
  kind: z.enum([
    'text',
    'date_range',
    'party',
    'single',
    'multi',
    'per_person',
    'boolean',
    'number',
    'list',
    'stays',
    'route',
    'budget',
  ]),
  ease: z.number().int().min(0).max(3),
  text: Localized,
  hint: Localized.optional(),
  options: z.array(z.strictObject({ value: z.union([z.string(), z.number()]), label: Localized })).optional(),
  default: z.unknown().optional(),
  assume: z.boolean().default(false),
});
export type Question = z.infer<typeof QuestionSchema> & { when?: Condition };

const GroupSchema = z.strictObject({ order: z.number().int(), weight: z.number().int(), label: Localized });

export const QuestionsFileSchema = z.strictObject({
  fields: z.partialRecord(FieldIdSchema, Localized),
  groups: z.record(z.string(), GroupSchema),
  questions: z.array(QuestionSchema),
  derivations: z.array(
    z.strictObject({
      when: ConditionSchema,
      set: z.partialRecord(FieldIdSchema, z.unknown()),
    }),
  ),
});
export type QuestionsFile = z.infer<typeof QuestionsFileSchema>;

const SourceSchema = z.strictObject({ title: z.string().min(1), url: z.url({ protocol: /^https$/ }) });

export const RuleSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    when: ConditionSchema,
    /** Advice rules are common sense, not facts, and may go without sources. */
    advice: z.boolean().default(false),
    /**
     * Arranging it costs money or needs personal data (a purchase, an application, health data
     * shared with a host): another agent acting on the plan must get the user's yes first.
     */
    approval: z.boolean().default(false),
    checklist: z.strictObject({ title: z.string().min(1).max(80), note: z.string().max(240).optional() }),
    sources: z.array(SourceSchema).default([]),
  })
  .refine((r) => r.advice || r.sources.length > 0, 'a rule with facts needs at least one source');
export type Rule = z.infer<typeof RuleSchema> & { when: Condition };

export interface OnboardingData {
  fieldLabels: QuestionsFile['fields'];
  groups: QuestionsFile['groups'];
  questions: Question[];
  derivations: QuestionsFile['derivations'];
  rules: Rule[];
}

const DATA_DIR = join(import.meta.dirname, '../data');

/**
 * The default answer of a question for one field. A question about several fields (e.g. R4:
 * travel.origin + travel.mode) gives its default as a map field → value.
 */
export function defaultFor(q: Pick<Question, 'fields' | 'default'>, field: FieldId): unknown {
  if (q.default === undefined) return undefined;
  if (q.fields.length === 1) return q.default;
  return (q.default as Partial<Record<FieldId, unknown>>)[field];
}

function check<S extends z.ZodType>(schema: S, value: unknown, file: string): z.infer<S> {
  const r = validate(schema, value);
  if (!r.ok) throw new Error(`Invalid onboarding data in ${file}:\n${r.text}`);
  return r.data;
}

export function loadData(dir = DATA_DIR): OnboardingData {
  const q = check(
    QuestionsFileSchema,
    parse(readFileSync(join(dir, 'questions.yaml'), 'utf8')),
    'questions.yaml',
  );
  const rules: Rule[] = [];
  for (const f of readdirSync(join(dir, 'rules'))
    .filter((x) => x.endsWith('.yaml'))
    .sort()) {
    rules.push(
      ...check(z.array(RuleSchema), parse(readFileSync(join(dir, 'rules', f), 'utf8')), `rules/${f}`),
    );
  }
  const ids = new Set<string>();
  for (const x of [...q.questions, ...rules]) {
    if (ids.has(x.id)) throw new Error(`Duplicate id in onboarding data: ${x.id}`);
    ids.add(x.id);
  }
  for (const x of q.questions) {
    if (!q.groups[x.group]) throw new Error(`Question ${x.id} uses unknown group ${x.group}`);
    // A default must be a valid answer, or "not sure" would save garbage into the brief.
    for (const f of x.fields) {
      const value = defaultFor(x as Question, f);
      if (value === undefined) continue;
      const r = validate(FIELD_SCHEMAS[f], value);
      if (!r.ok) throw new Error(`Invalid default of ${x.id} for ${f}:\n${r.text}`);
    }
  }
  const missing = FIELD_IDS.filter((f) => !q.fields[f]);
  if (missing.length) throw new Error(`Missing field labels: ${missing.join(', ')}`);
  return {
    fieldLabels: q.fields,
    groups: q.groups,
    questions: q.questions as Question[],
    derivations: q.derivations,
    rules: rules as Rule[],
  };
}

let cached: OnboardingData | undefined;
export function data(): OnboardingData {
  cached ??= loadData();
  return cached;
}
