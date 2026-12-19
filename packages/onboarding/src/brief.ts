import {
  activeModules,
  type Brief,
  type BriefField,
  FIELD_SCHEMAS,
  type FieldId,
  type FieldStatus,
  MODULES,
  type ModuleDefinition,
  type Stage,
  type ValidationProblem,
  validate,
} from '@trip-planner/schema';
import { evaluate } from './conditions.ts';
import { data, defaultFor, type OnboardingData, type Question } from './data.ts';
import { lookupFor } from './facts.ts';

export interface Answer {
  field: FieldId;
  value?: unknown;
  /** "confirmed" (user said it) by default; "inferred" when the model deduced it. */
  status?: 'confirmed' | 'inferred';
  /** User said "not sure / suggest something": take the default as `assumed`. */
  dont_know?: boolean;
}

const CORE_FOR_STAGE: FieldId[] = ['destination', 'dates', 'party'];

export function createBrief(input: { id: string; tripId: string; description?: string; now: Date }): Brief {
  const t = input.now.toISOString();
  return {
    id: input.id,
    trip_id: input.tripId,
    stage: 'draft',
    locale: 'en',
    description: input.description ?? '',
    fields: {},
    asked: [],
    created_at: t,
    updated_at: t,
  };
}

export function activeQuestions(brief: Pick<Brief, 'fields'>, d: OnboardingData = data()): Question[] {
  const l = lookupFor(brief);
  return d.questions.filter((q) => evaluate(q.when, l));
}

export function questionForField(field: FieldId, d: OnboardingData = data()): Question | undefined {
  return d.questions.find((q) => q.fields.includes(field));
}

/** Required = core + ★ of active branches + fields required by active modules (onboarding §11). */
export function requiredFields(brief: Pick<Brief, 'fields'>, d: OnboardingData = data()): FieldId[] {
  const out = new Set<FieldId>();
  for (const q of activeQuestions(brief, d)) if (q.required) for (const f of q.fields) out.add(f);
  for (const m of activeModules(brief)) for (const f of (MODULES[m] as ModuleDefinition).requires) out.add(f);
  return [...out];
}

const filled = (f: BriefField | undefined) => f !== undefined && f.status !== 'unknown';

export function computeStage(brief: Brief, d: OnboardingData = data()): Stage {
  if (brief.stage === 'generated') return 'generated';
  if (!CORE_FOR_STAGE.every((id) => filled(brief.fields[id]))) return 'draft';
  if (!filled(brief.fields.trip_types)) return 'core_done';
  const blocking = requiredFields(brief, d).some(
    (id) => !filled(brief.fields[id]) || brief.fields[id]?.needs_confirmation,
  );
  return blocking ? 'details' : 'ready';
}

const WEIGHT: Record<FieldStatus, number> = { confirmed: 1, inferred: 0.8, assumed: 0.5, unknown: 0 };

/** Weighted share of required fields that are filled, 0–100 (onboarding §11). */
export function completeness(brief: Brief, d: OnboardingData = data()): number {
  const req = requiredFields(brief, d);
  if (!req.length) return 0;
  const sum = req.reduce((acc, id) => acc + WEIGHT[brief.fields[id]?.status ?? 'unknown'], 0);
  return Math.round((sum / req.length) * 100);
}

function setField(
  brief: Brief,
  id: FieldId,
  value: unknown,
  status: FieldStatus,
  source: BriefField['source'],
  now: string,
) {
  // Only the month: propose exact days right away (assumed) instead of asking for them.
  const proposed = id === 'dates' ? proposeDates(value as DatesValue) : undefined;
  brief.fields[id] = {
    value: proposed ?? value,
    status: proposed ? 'assumed' : status,
    source: proposed ? 'default' : source,
    updated_at: now,
  };
}

type DatesValue = { start?: string; month?: string; part?: 'early' | 'mid' | 'late'; length_days?: number };

/**
 * Exact dates for a month-only answer: from the first Saturday of the month (or of its
 * middle / last part when the user said "mid" / "late", from the 11th / 21st) for
 * `length_days` (8 days = a week, if unknown). Plans need real days; the user sees them as
 * an assumption and corrects them with real dates whenever they know them.
 */
export function proposeDates(value: DatesValue) {
  if (value.start || !value.month) return undefined;
  const anchor = { early: '01', mid: '11', late: '21' }[value.part ?? 'early'];
  const first = new Date(`${value.month}-${anchor}T00:00:00Z`);
  const start = new Date(first.getTime() + ((6 - first.getUTCDay() + 7) % 7) * 864e5);
  const end = new Date(start.getTime() + ((value.length_days ?? 8) - 1) * 864e5);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  return {
    start: iso(start),
    end: iso(end),
    month: value.month,
    ...(value.part ? { part: value.part } : {}),
    flexible: true,
  };
}

/** Runs data-defined derivations and silent defaults until nothing changes. */
function settle(brief: Brief, d: OnboardingData, now: string): void {
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    const l = lookupFor(brief);
    for (const der of d.derivations) {
      if (!evaluate(der.when, l)) continue;
      for (const [id, value] of Object.entries(der.set) as [FieldId, unknown][]) {
        const cur = brief.fields[id];
        if (cur && (cur.source === 'user' || cur.source === 'model' || cur.source === 'booking')) continue;
        if (cur && JSON.stringify(cur.value) === JSON.stringify(value)) continue;
        setField(brief, id, value, 'confirmed', 'server', now);
        changed = true;
      }
    }
    for (const q of activeQuestions(brief, d)) {
      if (!q.assume) continue;
      for (const id of q.fields) {
        const value = defaultFor(q, id);
        if (value !== undefined && !filled(brief.fields[id])) {
          setField(brief, id, value, 'assumed', 'default', now);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
}

export interface ApplyResult {
  brief: Brief;
  problems: ValidationProblem[];
  /** Fields that stayed unknown after "not sure" (no default to assume). */
  skipped: FieldId[];
}

export function applyAnswers(
  input: Brief,
  answers: Answer[],
  opts: { now: Date; source?: 'user' | 'model' | 'booking' | 'inspiration'; d?: OnboardingData },
): ApplyResult {
  const d = opts.d ?? data();
  const now = opts.now.toISOString();
  const brief: Brief = structuredClone(input);
  const problems: ValidationProblem[] = [];
  const skipped: FieldId[] = [];

  answers.forEach((a, i) => {
    if (!(a.field in FIELD_SCHEMAS)) {
      problems.push({ path: `answers[${i}].field`, message: `Unknown field "${a.field}"` });
      return;
    }
    if (a.dont_know) {
      const q = questionForField(a.field, d);
      const value = q && defaultFor(q, a.field);
      if (value !== undefined) setField(brief, a.field, value, 'assumed', 'default', now);
      // No idea when at all: a working week next month (assumed), changed whenever they know.
      else if (a.field === 'dates' && !filled(brief.fields.dates)) {
        const next = new Date(opts.now);
        next.setUTCDate(1);
        next.setUTCMonth(next.getUTCMonth() + 1);
        setField(brief, 'dates', { month: next.toISOString().slice(0, 7) }, 'assumed', 'default', now);
      }
      // Already assumed (e.g. proposed dates): "not sure" keeps it.
      else if (!filled(brief.fields[a.field])) skipped.push(a.field);
      return;
    }
    const r = validate(FIELD_SCHEMAS[a.field], a.value);
    if (!r.ok) {
      for (const p of r.problems)
        problems.push({
          ...p,
          path: `answers[${i}].value${p.path === '(whole document)' ? '' : `.${p.path}`}`,
        });
      return;
    }
    setField(brief, a.field, r.data, a.status ?? 'confirmed', opts.source ?? 'user', now);
  });

  settle(brief, d, now);
  brief.stage = computeStage(brief, d);
  brief.updated_at = now;
  return { brief, problems, skipped };
}

/**
 * Remembers what was asked. When a question comes up again (it was left unanswered) and has
 * a default, the default is taken as `assumed`, so onboarding never loops on it. Only the
 * destination and event details have no default; the text tells the model why they matter.
 */
export function recordAsked(input: Brief, ids: string[], now: Date, d: OnboardingData = data()): Brief {
  const brief: Brief = structuredClone(input);
  for (const id of ids) {
    const before = brief.asked.filter((x) => x === id).length;
    brief.asked.push(id);
    const q = d.questions.find((x) => x.id === id);
    if (before >= 1 && q)
      for (const f of q.fields) {
        const value = defaultFor(q, f);
        if (value !== undefined && !filled(brief.fields[f]))
          setField(brief, f, value, 'assumed', 'default', now.toISOString());
      }
  }
  brief.stage = computeStage(brief, d);
  return brief;
}

/** User clicked "Generate plan": assumed and inferred fields count as accepted. */
export function acceptBrief(input: Brief, now: Date): Brief {
  return { ...structuredClone(input), accepted_at: now.toISOString(), updated_at: now.toISOString() };
}
