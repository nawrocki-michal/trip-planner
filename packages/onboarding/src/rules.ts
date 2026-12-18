import type { Brief } from '@trip-planner/schema';
import { evaluate } from './conditions.ts';
import { data, type OnboardingData } from './data.ts';
import { computeFacts, lookupFor } from './facts.ts';

export interface Trap {
  rule_id: string;
  title: string;
  note?: string;
  advice: boolean;
  sources: { title: string; url: string }[];
}

const fill = (s: string, facts: Record<string, unknown>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(facts[k] ?? ''));

/** Curated destination traps that apply to this brief (onboarding §9). */
export function evaluateTraps(brief: Pick<Brief, 'fields'>, d: OnboardingData = data()): Trap[] {
  const l = lookupFor(brief);
  const facts = computeFacts(brief);
  return d.rules
    .filter((r) => evaluate(r.when, l))
    .map((r) => ({
      rule_id: r.id,
      title: fill(r.checklist.title, facts),
      ...(r.checklist.note ? { note: fill(r.checklist.note, facts) } : {}),
      advice: r.advice,
      sources: r.sources,
    }));
}
