import { z } from 'zod';

z.config(z.locales.en());

type AnySchema = z.core.$ZodType;
type Def = { type: string; [k: string]: unknown };

const defOf = (s: AnySchema): Def => (s as unknown as { _zod: { def: Def } })._zod.def;

function examplesOf(s: AnySchema): unknown[] | undefined {
  const meta = z.globalRegistry.get(s) as { examples?: unknown[] } | undefined;
  return meta?.examples;
}

const WRAPPERS = new Set(['optional', 'nullable', 'default', 'prefault', 'readonly', 'catch', 'nonoptional']);

/** Unwraps optional/default/pipe… collecting the first example found on the way. */
function unwrap(s: AnySchema): { schema: AnySchema; example?: unknown } {
  let cur = s;
  let example: unknown;
  for (let i = 0; i < 20; i++) {
    example ??= examplesOf(cur)?.[0];
    const d = defOf(cur);
    if (WRAPPERS.has(d.type)) cur = d.innerType as AnySchema;
    else if (d.type === 'pipe') cur = d.in as AnySchema;
    else break;
  }
  example ??= examplesOf(cur)?.[0];
  return { schema: cur, example };
}

function step(s: AnySchema, key: PropertyKey, data: unknown): AnySchema | undefined {
  const { schema } = unwrap(s);
  const d = defOf(schema);
  if (d.type === 'object') return (d.shape as Record<string, AnySchema>)[String(key)];
  if (d.type === 'array') return d.element as AnySchema;
  if (d.type === 'record') return d.valueType as AnySchema;
  if (d.type === 'union') {
    const options = d.options as AnySchema[];
    const disc = d.discriminator as string | undefined;
    const dv = disc && data && typeof data === 'object' ? (data as Record<string, unknown>)[disc] : undefined;
    for (const o of options) {
      const od = defOf(unwrap(o).schema);
      if (disc && od.type === 'object') {
        const lit = defOf((od.shape as Record<string, AnySchema>)[disc]!);
        if (!(lit.values as unknown[] | undefined)?.includes(dv)) continue;
      }
      const next = step(o, key, data);
      if (next) return next;
    }
  }
  return undefined;
}

function schemaAt(root: AnySchema, path: PropertyKey[], input: unknown): AnySchema | undefined {
  let s: AnySchema | undefined = root;
  let data: unknown = input;
  for (const key of path) {
    if (!s) return undefined;
    s = step(s, key, data);
    data = data && typeof data === 'object' ? (data as Record<PropertyKey, unknown>)[key] : undefined;
  }
  return s;
}

/** For an object with unexpected keys: the keys it does accept. */
function allowedKeysAt(root: AnySchema, path: PropertyKey[], input: unknown): string | undefined {
  const s = schemaAt(root, path, input);
  if (!s) return undefined;
  const d = defOf(unwrap(s).schema);
  return d.type === 'object' ? `allowed: ${Object.keys(d.shape as object).join(', ')}` : undefined;
}

/** Best-effort example value for the schema at `path`. */
export function exampleAt(root: AnySchema, path: PropertyKey[], input: unknown): string | undefined {
  const s = schemaAt(root, path, input);
  if (!s) return undefined;
  const { schema, example } = unwrap(s);
  if (example !== undefined) return JSON.stringify(example);
  const d = defOf(schema);
  if (d.type === 'enum') return `one of: ${Object.values(d.entries as Record<string, string>).join(', ')}`;
  if (d.type === 'literal') return JSON.stringify((d.values as unknown[])[0]);
  if (d.type === 'boolean') return 'true or false';
  return undefined;
}

export function formatPath(path: PropertyKey[]): string {
  let out = '';
  for (const p of path) out += typeof p === 'number' ? `[${p}]` : out ? `.${String(p)}` : String(p);
  return out || '(whole document)';
}

export interface ValidationProblem {
  path: string;
  message: string;
  example?: string;
}

export function describeIssues(
  schema: AnySchema,
  error: z.ZodError,
  input: unknown,
  limit = 25,
): ValidationProblem[] {
  return error.issues.slice(0, limit).map((iss) => {
    const path = formatPath(iss.path);
    if (iss.code === 'unrecognized_keys') {
      const allowed = allowedKeysAt(schema, iss.path, input);
      return { path, message: allowed ? `${iss.message} (${allowed})` : iss.message };
    }
    const example = exampleAt(schema, iss.path, input);
    return { path, message: iss.message, ...(example ? { example } : {}) };
  });
}

/** Model-facing text: one line per problem with the path, what is wrong, and a valid example. */
export function formatProblems(problems: ValidationProblem[], total?: number): string {
  const lines = problems.map((p) => `- ${p.path}: ${p.message}${p.example ? `. Example: ${p.example}` : ''}`);
  if (total && total > problems.length) lines.push(`…and ${total - problems.length} more problems.`);
  return lines.join('\n');
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; problems: ValidationProblem[]; text: string };

export function validate<S extends z.ZodType>(schema: S, input: unknown): ValidationResult<z.infer<S>> {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const problems = describeIssues(schema, r.error, input);
  return { ok: false, problems, text: formatProblems(problems, r.error.issues.length) };
}
