import {
  activeModules,
  type Brief,
  type FieldId,
  MODULES,
  type ModuleDefinition,
  type Stage,
} from '@trip-planner/schema';
import { activeQuestions, completeness, requiredFields } from './brief.ts';
import { type Condition, referenced } from './conditions.ts';
import { data, type OnboardingData, type Question } from './data.ts';
import { FACT_FIELDS } from './facts.ts';

export const MAX_PER_ROUND = 4;

export interface QuestionView {
  id: string;
  group: string;
  kind: Question['kind'];
  fields: FieldId[];
  text: string;
  hint?: string;
  options?: { value: string | number; label: string }[];
  default?: unknown;
  required: boolean;
  /** How many times this question was already asked (skipped answers). */
  asked_before: number;
  /** What the brief holds now, when the question is a confirmation (only the month known, inferred). */
  current?: { field: FieldId; value: unknown; status: string }[];
}

export interface NextQuestions {
  stage: Stage;
  completeness: number;
  questions: QuestionView[];
  /** Short instruction for the host model (onboarding §12). */
  instruction: string;
}

/** Fields a condition depends on, directly or through computed facts. */
function readsField(c: Condition | undefined, field: FieldId): boolean {
  const r = referenced(c);
  return r.fields.has(field) || [...r.facts].some((f) => FACT_FIELDS[f]?.includes(field));
}

/** How many other things depend on a field: modules requiring it, rules and questions reading it. */
function dependents(field: FieldId, brief: Pick<Brief, 'fields'>, d: OnboardingData): number {
  let n = 0;
  for (const m of activeModules(brief)) if ((MODULES[m] as ModuleDefinition).requires.includes(field)) n++;
  for (const r of d.rules) if (readsField(r.when, field)) n++;
  for (const q of d.questions) if (!q.fields.includes(field) && readsField(q.when, field)) n++;
  return n;
}

const GATE: Partial<Record<Stage, FieldId[] | 'all'>> = {
  draft: ['destination', 'dates', 'party'],
  core_done: ['trip_types'],
  details: 'all',
};

function toView(q: Question, brief: Brief, required: boolean): QuestionView {
  const current = q.fields
    .map((f) => ({ field: f, f: brief.fields[f] }))
    .filter((x) => x.f && x.f.status !== 'unknown')
    .map((x) => ({ field: x.field, value: x.f!.value, status: x.f!.status }));
  return {
    id: q.id,
    group: q.group,
    kind: q.kind,
    fields: q.fields,
    text: q.text.en,
    ...(q.hint ? { hint: q.hint.en } : {}),
    ...(q.options ? { options: q.options.map((o) => ({ value: o.value, label: o.label.en })) } : {}),
    ...(q.default !== undefined ? { default: q.default } : {}),
    required,
    asked_before: brief.asked.filter((id) => id === q.id).length,
    ...(current.length ? { current } : {}),
  };
}

/**
 * Picks the next round (onboarding §12): required fields that are unknown or need
 * confirmation; score = blocks_stage × 3 + dependents + ease; one topic per round,
 * leftover slots filled with optional questions of the same topic.
 */
export function nextQuestions(brief: Brief, d: OnboardingData = data()): NextQuestions {
  const req = new Set(requiredFields(brief, d));
  const gate = GATE[brief.stage];
  const blocks = (f: FieldId) => (gate === 'all' ? req.has(f) : (gate?.includes(f) ?? false));
  const open = (f: FieldId) => {
    const x = brief.fields[f];
    return !x || x.status === 'unknown' || x.needs_confirmation === true;
  };

  const scored = activeQuestions(brief, d)
    .map((q) => {
      const needed = q.fields.some((f) => req.has(f) && open(f));
      const optional = !needed && !q.assume && q.fields.every((f) => !req.has(f) && open(f));
      // Only an open field can block the stage; answered ones must not lift the question.
      const blocking = q.fields.some((f) => open(f) && blocks(f));
      const score =
        (blocking ? 3 : 0) +
        q.fields.reduce((n, f) => n + dependents(f, brief, d), 0) +
        q.ease +
        d.groups[q.group]!.weight;
      const confirm = q.fields.some((f) => brief.fields[f]?.needs_confirmation === true);
      return { q, needed, optional, confirm, blocking, score };
    })
    .filter((x) => x.needed || x.optional);

  const needed = scored.filter((x) => x.needed);
  let questions: QuestionView[] = [];
  if (needed.length) {
    const byGroup = new Map<string, typeof needed>();
    for (const x of needed) byGroup.set(x.q.group, [...(byGroup.get(x.q.group) ?? []), x]);
    // A topic that unblocks the stage always goes first (core before logistics, §4 of the
    // product rules): dependents of many-rule fields like travel.mode must not outrank it.
    const blockingOf = (xs: typeof needed) => (xs.some((x) => x.blocking) ? 1 : 0);
    const best = [...byGroup.entries()].sort(
      ([ga, a], [gb, b]) =>
        blockingOf(b) - blockingOf(a) ||
        Math.max(...b.map((x) => x.score)) - Math.max(...a.map((x) => x.score)) ||
        d.groups[ga]!.order - d.groups[gb]!.order,
    )[0]!;
    const group = best[0];
    let round = best[1].sort((a, b) => b.score - a.score).slice(0, MAX_PER_ROUND);
    // Quick confirmations (e.g. exact dates when only the month is known) ride along.
    const confirmations = needed.filter((x) => x.confirm && !round.includes(x));
    round = [...confirmations, ...round].slice(0, MAX_PER_ROUND);
    const fill = scored
      .filter((x) => x.optional && x.q.group === group)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_PER_ROUND - round.length);
    // Shown in the data order (a form reads top-down: where, when, who…), required first.
    const order = (x: { q: Question }) => d.questions.indexOf(x.q);
    questions = [
      ...round.sort((a, b) => order(a) - order(b)).map((x) => toView(x.q, brief, true)),
      ...fill.sort((a, b) => order(a) - order(b)).map((x) => toView(x.q, brief, false)),
    ];
  }

  const instruction = questions.length
    ? 'With the Trip Planner form (MCP Apps) the form asks these questions and saves the answers itself – do not repeat them in chat. Without widgets, ask exactly these questions in one message. Never add your own; save answers given in chat with update_brief.'
    : brief.stage === 'ready'
      ? 'The brief is ready – ask whether to prepare the plan (get_planning_context).'
      : 'No questions for now.';
  return { stage: brief.stage, completeness: completeness(brief, d), questions, instruction };
}
