import { type Child, h } from '@trip-planner/dom';
import { t } from '@trip-planner/i18n';

/** A question as returned by get_next_questions / update_brief (structuredContent.questions). */
export interface QuestionPayload {
  id: string;
  kind: string;
  fields: string[];
  text: string;
  hint?: string;
  options?: { value: string | number; label: string }[];
  required: boolean;
  current?: { field: string; value: unknown; status: string }[];
  /** JSON Schema of each field's value (as a string). */
  formats: Record<string, string>;
}

export interface Answer {
  field: string;
  value?: unknown;
  dont_know?: boolean;
}

/** A control renders itself and reports the value; `free` values go to the chat as text. */
interface Control {
  node: Child;
  read: () => { value?: unknown; free?: string } | null;
}

type Schema = {
  type?: string;
  enum?: unknown[];
  items?: Schema;
  properties?: Record<string, Schema>;
  anyOf?: Schema[];
};

/** Only pasted booking confirmations go to the model as text (it extracts them); the rest is saved. */
const FREE_TEXT_FIELDS = new Set(['bookings']);

function chips(
  options: { value: string | number; label: string }[],
  multi: boolean,
  initial: unknown,
): { node: HTMLElement; get: () => (string | number)[] } {
  const chosen = new Set<string | number>(
    Array.isArray(initial)
      ? (initial as (string | number)[])
      : initial !== undefined
        ? [initial as string | number]
        : [],
  );
  const node = h('div', { class: 'opts' });
  const draw = () => {
    node.replaceChildren(
      ...options.map((o) =>
        h(
          'button',
          {
            type: 'button',
            class: 'opt',
            'aria-pressed': String(chosen.has(o.value)),
            on: {
              click: () => {
                if (!multi) chosen.clear();
                if (multi && chosen.has(o.value)) chosen.delete(o.value);
                else chosen.add(o.value);
                draw();
              },
            },
          },
          o.label,
        ),
      ),
    );
  };
  draw();
  return { node, get: () => [...chosen] };
}

const input = (type: string, attrs: Record<string, string> = {}) =>
  h('input', { type, ...attrs }) as HTMLInputElement;

function datesControl(current: unknown): Control {
  const cur = (current ?? {}) as { start?: string; end?: string; month?: string; length_days?: number };
  const start = input('date', cur.start ? { value: cur.start } : {});
  const end = input('date', cur.end ? { value: cur.end } : {});
  const month = input('month', cur.month ? { value: cur.month } : {});
  const length = input('number', {
    min: '1',
    max: '60',
    ...(cur.length_days ? { value: String(cur.length_days) } : {}),
  });
  return {
    node: h(
      'div',
      { class: 'row' },
      h('label', { class: 'field' }, t('w.from'), start),
      h('label', { class: 'field' }, t('w.to'), end),
      h('label', { class: 'field' }, `${t('w.only_month')}: ${t('w.month')}`, month),
      h('label', { class: 'field' }, t('w.length'), length),
    ),
    read: () => {
      if (start.value && end.value) return { value: { start: start.value, end: end.value, flexible: false } };
      if (month.value)
        return {
          value: {
            month: month.value,
            flexible: true,
            ...(length.value ? { length_days: Number(length.value) } : {}),
          },
        };
      return null;
    },
  };
}

function partyControl(current: unknown): Control {
  const cur = (current ?? { adults: 2, children: [] }) as { adults: number; children: { age: number }[] };
  const adults = input('number', { min: '1', max: '30', value: String(cur.adults ?? 2) });
  const kids = h('div', { class: 'row' });
  const addKid = (age = 6) => kids.appendChild(input('number', { min: '0', max: '17', value: String(age) }));
  for (const c of cur.children ?? []) addKid(c.age);
  return {
    node: h(
      'div',
      { class: 'row' },
      h('label', { class: 'field' }, t('w.adults'), adults),
      h('div', { class: 'field' }, t('w.children_ages'), kids),
      h('button', { type: 'button', class: 'linkbtn', on: { click: () => addKid() } }, t('w.add_child')),
    ),
    read: () => ({
      value: {
        adults: Math.max(1, Number(adults.value) || 1),
        children: [...kids.querySelectorAll('input')].map((i) => ({
          age: Number((i as HTMLInputElement).value) || 0,
        })),
      },
    }),
  };
}

function staysControl(q: QuestionPayload, current: unknown): Control {
  const cur = (current ?? {}) as { status?: string; bases?: { name: string }[] };
  const c = chips(q.options ?? [], false, cur.status);
  const where = input('text', {
    placeholder: t('w.where'),
    value: cur.bases?.map((b) => b.name).join('; ') ?? '',
  });
  return {
    node: h('div', null, c.node, h('div', { class: 'row' }, where)),
    read: () => {
      const status = c.get()[0];
      if (!status) return null;
      const bases = where.value
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((name) => ({ name }));
      return { value: { status, bases } };
    },
  };
}

/** One row per person: name + option chips (ski level, diet…). */
function perPersonControl(q: QuestionPayload, schema: Schema, current: unknown, people: number): Control {
  const key = schema.items?.properties?.diet ? 'diet' : 'value';
  const rows: { who: HTMLInputElement; get: () => (string | number)[] }[] = [];
  const list = h('div');
  const add = (who = '', value?: unknown) => {
    const name = input('text', { placeholder: t('w.person', { n: rows.length + 1 }), value: who });
    const c = chips(q.options ?? [], false, value);
    rows.push({ who: name, get: c.get });
    list.appendChild(h('div', { class: 'row' }, name, c.node));
  };
  const cur = Array.isArray(current) ? (current as Record<string, unknown>[]) : [];
  if (cur.length) for (const r of cur) add(String(r.who ?? ''), r[key]);
  else for (let i = 0; i < Math.max(1, Math.min(people, 8)); i++) add();
  return {
    node: h(
      'div',
      null,
      list,
      h('button', { type: 'button', class: 'linkbtn', on: { click: () => add() } }, t('w.add_person')),
    ),
    read: () => {
      const value = rows
        .map((r) => ({ who: r.who.value.trim(), v: r.get()[0] }))
        .filter((r) => r.v !== undefined)
        .map((r) => ({ ...(r.who ? { who: r.who } : {}), [key]: r.v }));
      return value.length ? { value } : null;
    },
  };
}

const num = (min: number, max: number, value?: unknown) =>
  input('number', {
    min: String(min),
    max: String(max),
    ...(value !== undefined ? { value: String(value) } : {}),
  });

/** A few labelled inputs that together make one object value (beach.split, nature.fitness…). */
function objectControl(
  parts: { key: string; label: string; el: HTMLInputElement; parse: (v: string) => unknown }[],
  required: string[],
  extra: Record<string, unknown> = {},
): Control {
  return {
    node: h(
      'div',
      { class: 'row' },
      parts.map((p) => h('label', { class: 'field' }, p.label, p.el)),
    ),
    read: () => {
      const value: Record<string, unknown> = { ...extra };
      for (const p of parts) if (p.el.value.trim()) value[p.key] = p.parse(p.el.value.trim());
      return required.every((k) => value[k] !== undefined) ? { value } : null;
    },
  };
}

/** Budget per person: an amount in PLN and/or a level (budget / mid-range / no limit). */
function budgetControl(q: QuestionPayload, current: unknown): Control {
  const cur = (current ?? {}) as { level?: string; amount?: number };
  const amount = num(100, 1_000_000, cur.amount);
  const level = chips(q.options ?? [], false, cur.level);
  return {
    node: h(
      'div',
      null,
      h('div', { class: 'row' }, h('label', { class: 'field' }, t('w.budget_amount'), amount)),
      level.node,
    ),
    read: () => {
      const a = Number(amount.value);
      const l = level.get()[0] as string | undefined;
      if (!a && !l) return null;
      // Without a level the amount decides it roughly; the model plans from the amount anyway.
      const derived = a ? (a < 5000 ? 'low' : a < 15000 ? 'medium' : 'high') : 'medium';
      return {
        value: {
          level: l ?? derived,
          ...(a ? { amount: a, currency: 'PLN', per: 'person' } : {}),
        },
      };
    },
  };
}

function destinationControl(current: unknown): Control {
  const cur = current as { name?: string } | undefined;
  const name = input('text', { placeholder: t('w.dest_placeholder'), value: cur?.name ?? '' });
  return {
    node: name,
    read: () => (name.value.trim() ? { value: { name: name.value.trim() } } : null),
  };
}

function structuredControl(field: string, current: unknown): Control | null {
  const cur = (current ?? {}) as Record<string, unknown>;
  const toInt = (v: string) => Math.round(Number(v));
  const text = (v: string) => v;
  switch (field) {
    case 'destination':
      return destinationControl(current);
    case 'beach.split':
      return objectControl(
        [
          { key: 'beach_days', label: t('w.beach_days'), el: num(0, 60, cur.beach_days), parse: toInt },
          { key: 'trip_days', label: t('w.trip_days'), el: num(0, 60, cur.trip_days), parse: toInt },
        ],
        ['beach_days', 'trip_days'],
      );
    case 'nature.fitness':
      return objectControl(
        [
          { key: 'km', label: t('w.km'), el: num(1, 60, cur.km), parse: Number },
          { key: 'ascent_m', label: t('w.ascent'), el: num(0, 4000, cur.ascent_m), parse: toInt },
        ],
        ['km', 'ascent_m'],
      );
    case 'event.details':
      return objectControl(
        [
          {
            key: 'name',
            label: t('w.event_name'),
            el: input('text', { value: String(cur.name ?? '') }),
            parse: text,
          },
          {
            key: 'date',
            label: t('w.event_date'),
            el: input('date', cur.date ? { value: String(cur.date) } : {}),
            parse: text,
          },
        ],
        ['name'],
      );
    case 'road.route': {
      const shape = chips(
        [
          { value: 'a_to_b', label: t('w.route_a_to_b') },
          { value: 'loop', label: t('w.route_loop') },
        ],
        false,
        cur.shape,
      );
      const stops = input('text', {
        placeholder: t('w.must_stops'),
        value: Array.isArray(cur.must_stops) ? cur.must_stops.join('; ') : '',
      });
      return {
        node: h('div', null, shape.node, h('div', { class: 'row' }, stops)),
        read: () => {
          const s = shape.get()[0];
          if (!s) return null;
          const must_stops = stops.value
            .split(';')
            .map((x) => x.trim())
            .filter(Boolean);
          return { value: { shape: s, must_stops } };
        },
      };
    }
  }
  return null;
}

export function controlFor(q: QuestionPayload, field: string, people: number): Control {
  const schema = JSON.parse(q.formats[field] ?? '{}') as Schema;
  const current = q.current?.find((c) => c.field === field)?.value;
  if (field === 'dates') return datesControl(current);
  if (field === 'party') return partyControl(current);
  if (field === 'stays') return staysControl(q, current);
  if (field === 'budget') return budgetControl(q, current);
  const structured = structuredControl(field, current);
  if (structured) return structured;
  if (q.kind === 'per_person') return perPersonControl(q, schema, current, people);
  if (FREE_TEXT_FIELDS.has(field)) {
    const ta = h('textarea', { rows: '2' }) as HTMLTextAreaElement;
    return {
      node: h('label', { class: 'field' }, ta, h('span', { class: 'hint' }, t('w.free_text_note'))),
      read: () => (ta.value.trim() ? { free: ta.value.trim() } : null),
    };
  }
  const isArray = schema.type === 'array';
  const enumLike = schema.enum ?? schema.items?.enum ?? (schema.anyOf ? [] : undefined);
  if (q.options && (enumLike || field === 'budget')) {
    const c = chips(
      q.options,
      isArray,
      field === 'budget' ? (current as { level?: string })?.level : current,
    );
    return {
      node: c.node,
      read: () => {
        const v = c.get();
        if (!v.length) return null;
        if (field === 'budget') return { value: { level: v[0] } };
        return { value: isArray ? v : v[0] };
      },
    };
  }
  if (schema.type === 'boolean') {
    const c = chips(
      [
        { value: 'yes', label: t('w.yes') },
        { value: 'no', label: t('w.no') },
      ],
      false,
      current === true ? 'yes' : current === false ? 'no' : undefined,
    );
    return { node: c.node, read: () => (c.get().length ? { value: c.get()[0] === 'yes' } : null) };
  }
  if (schema.type === 'number' || schema.type === 'integer') {
    const n = input('number', current !== undefined ? { value: String(current) } : {});
    return { node: n, read: () => (n.value ? { value: Number(n.value) } : null) };
  }
  if (isArray) {
    const ta = h(
      'textarea',
      { rows: '2' },
      Array.isArray(current) ? current.join('\n') : '',
    ) as HTMLTextAreaElement;
    return {
      node: ta,
      read: () => {
        const lines = ta.value
          .split(/\n|;/)
          .map((s) => s.trim())
          .filter(Boolean);
        return lines.length ? { value: lines } : null;
      },
    };
  }
  const txt = input('text', typeof current === 'string' ? { value: current } : {});
  return { node: txt, read: () => (txt.value.trim() ? { value: txt.value.trim() } : null) };
}

export interface RenderedQuestion {
  node: HTMLElement;
  collect: () => { answers: Answer[]; free: string[] };
}

export function renderQuestion(q: QuestionPayload, people: number): RenderedQuestion {
  const controls = q.fields.map((f) => ({ field: f, c: controlFor(q, f, people) }));
  const dk = input('checkbox');
  const node = h(
    'div',
    { class: 'wcard', 'data-q': q.id },
    h('h3', null, q.text),
    q.hint ? h('p', { class: 'hint' }, q.hint) : null,
    controls.map((x) => x.c.node),
    h('label', { class: 'dk' }, dk, t('w.dont_know')),
  );
  return {
    node,
    collect: () => {
      if (dk.checked) return { answers: q.fields.map((field) => ({ field, dont_know: true })), free: [] };
      const answers: Answer[] = [];
      const free: string[] = [];
      for (const { field, c } of controls) {
        const r = c.read();
        if (!r) continue;
        if (r.free !== undefined) free.push(`${q.text} ${r.free}`);
        else answers.push({ field, value: r.value });
      }
      return { answers, free };
    },
  };
}
