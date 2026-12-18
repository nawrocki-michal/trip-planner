import { z } from 'zod';

/**
 * Tiny condition language used by question and rule data (YAML), so that branching
 * lives in data, not in `if`s. A leaf looks at a brief field or a computed fact:
 *   { field: travel.mode, eq: car }
 *   { fact: countries, includes_any: [AT, CH] }
 *   { all: [...] } / { any: [...] } / { not: {...} }
 */
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | ({ field: string } & Ops)
  | ({ fact: string } & Ops);

interface Ops {
  eq?: unknown;
  ne?: unknown;
  in?: unknown[];
  includes?: unknown;
  includes_any?: unknown[];
  non_empty?: boolean;
  known?: boolean;
  gte?: number;
  lte?: number;
}

const OpsSchema = {
  eq: z.unknown().optional(),
  ne: z.unknown().optional(),
  in: z.array(z.unknown()).optional(),
  includes: z.unknown().optional(),
  includes_any: z.array(z.unknown()).optional(),
  non_empty: z.boolean().optional(),
  known: z.boolean().optional(),
  gte: z.number().optional(),
  lte: z.number().optional(),
};

export const ConditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.strictObject({ all: z.array(ConditionSchema) }),
    z.strictObject({ any: z.array(ConditionSchema) }),
    z.strictObject({ not: ConditionSchema }),
    z.strictObject({ field: z.string(), ...OpsSchema }),
    z.strictObject({ fact: z.string(), ...OpsSchema }),
  ]),
) as z.ZodType<Condition>;

export interface Lookup {
  /** Value of a known brief field (undefined when unknown). */
  field(id: string): unknown;
  fact(id: string): unknown;
}

const has = (v: unknown, x: unknown) => Array.isArray(v) && v.includes(x);

export function evaluate(c: Condition | undefined, l: Lookup): boolean {
  if (!c) return true;
  if ('all' in c) return c.all.every((x) => evaluate(x, l));
  if ('any' in c) return c.any.some((x) => evaluate(x, l));
  if ('not' in c) return !evaluate(c.not, l);
  const v = 'field' in c ? l.field(c.field) : l.fact(c.fact);
  if (c.known !== undefined && (v !== undefined) !== c.known) return false;
  if (c.eq !== undefined && v !== c.eq) return false;
  if (c.ne !== undefined && v === c.ne) return false;
  if (c.in && !c.in.includes(v)) return false;
  if (c.includes !== undefined && !has(v, c.includes)) return false;
  if (c.includes_any && !c.includes_any.some((x) => has(v, x))) return false;
  if (c.non_empty !== undefined) {
    const ne = Array.isArray(v) ? v.length > 0 : v !== undefined && v !== '' && v !== null;
    if (ne !== c.non_empty) return false;
  }
  if (c.gte !== undefined && !(typeof v === 'number' && v >= c.gte)) return false;
  if (c.lte !== undefined && !(typeof v === 'number' && v <= c.lte)) return false;
  return true;
}

/** Fields and facts a condition reads (used to score how much a question matters). */
export function referenced(
  c: Condition | undefined,
  out = { fields: new Set<string>(), facts: new Set<string>() },
) {
  if (!c) return out;
  if ('all' in c) for (const x of c.all) referenced(x, out);
  else if ('any' in c) for (const x of c.any) referenced(x, out);
  else if ('not' in c) referenced(c.not, out);
  else if ('field' in c) out.fields.add(c.field);
  else out.facts.add(c.fact);
  return out;
}
