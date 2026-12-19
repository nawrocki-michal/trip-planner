import { data, formatValue } from '@trip-planner/onboarding';
import {
  type Brief,
  type FieldId,
  fieldValue,
  type Item,
  type ModuleOf,
  type ModuleType,
  type Money,
  type NextAction,
  PLAN_VERSION,
  parseRichText,
  type RichNode,
  type TripDocument,
  type TripPlan,
} from '@trip-planner/schema';

/**
 * The trip as data for another agent: brief + validated trip document → TripPlan.
 * Deterministic: nothing is guessed (a price without a number stays `amount: null`), and the
 * next actions with their approval flags come from fixed rules, not from the model.
 */

export interface PlanInput {
  trip_id: string;
  brief: Brief;
  doc: TripDocument;
  status: TripPlan['status'];
  version: number | null;
  url: string | null;
  preview_url?: string | null;
  now: Date;
}

/** RichText → plain text. A link keeps its address: "label (https://…)". */
export function plainText(src: string): string {
  const walk = (nodes: RichNode[]): string =>
    nodes
      .map((n) => {
        if (n.type === 'text') return n.value;
        const inner = walk(n.children);
        if (n.type === 'strong') return inner;
        return inner === n.href ? n.href : `${inner} (${n.href})`;
      })
      .join('');
  return walk(parseRichText(src));
}

const plainOrNull = (s: string | undefined) => (s ? plainText(s) : null);

const item = (i: Item): TripPlan['days'][number]['fixed'][number] => ({
  time: i.time || null,
  text: plainText(i.text),
  place_id: i.place_id ?? null,
  source_ids: i.source_ids ?? [],
});

interface Priced {
  amount?: number;
  currency?: string;
  unit?: Money['unit'];
}

/** The text stays for people; the number only when the planner gave one. */
export function money(display: string | undefined, p: Priced): Money | null {
  if (!display && p.amount === undefined) return null;
  return {
    display: display ?? `${p.amount} ${p.currency ?? ''}`.trim(),
    amount: p.amount ?? null,
    currency: p.currency ?? null,
    unit: p.unit ?? null,
  };
}

const modulesOf = <T extends ModuleType>(doc: TripDocument, type: T) =>
  doc.modules.filter((m): m is ModuleOf<T> => m.type === type);

function logistics(doc: TripDocument): TripPlan['logistics'] {
  const offers = modulesOf(doc, 'offers');
  const out: TripPlan['logistics'] = {
    budget_estimate: null,
    stays: [],
    flights: [],
    activities: [],
    tickets: [],
  };
  const lists = { stay: out.stays, flight: out.flights, activity: out.activities };
  for (const m of offers) {
    if (m.budget && !out.budget_estimate) out.budget_estimate = money(m.budget.estimate, m.budget);
    for (const sec of m.sections) {
      const list = lists[sec.kind];
      for (const x of sec.items)
        list.push({
          id: `${sec.kind}-${list.length + 1}`,
          name: x.name,
          area: x.area ?? null,
          url: x.url ?? null,
          price: money(x.price, x),
          note: plainOrNull(x.note),
          source_ids: x.source_ids ?? m.source_ids ?? [],
        });
    }
  }
  for (const m of modulesOf(doc, 'tickets'))
    for (const x of m.items)
      out.tickets.push({
        id: x.id,
        title: x.title,
        status: x.status,
        date: x.date ?? null,
        time: x.time || null,
        book_by: x.book_by ?? null,
        url: x.url ?? null,
        price: money(x.price, x),
        note: plainOrNull(x.note),
        source_ids: x.source_ids ?? [],
      });
  return out;
}

/** Brief fields the planner assumed or deduced; confirmed and unknown ones are left out. */
export function assumptions(brief: Pick<Brief, 'fields'>): TripPlan['assumptions'] {
  return Object.entries(brief.fields)
    .filter(([, f]) => f.status === 'assumed' || f.status === 'inferred')
    .map(([field, f]) => ({
      field,
      value: f.value,
      status: f.status as 'assumed' | 'inferred',
      source: f.source ?? null,
    }));
}

function label(field: string): string {
  return data().fieldLabels[field as FieldId]?.en ?? field;
}

function readable(field: string, value: unknown): string {
  try {
    return formatValue(field as FieldId, value);
  } catch {
    return JSON.stringify(value);
  }
}

/**
 * What is left to do, and where the next agent's autonomy ends: everything that costs money
 * or needs personal data requires the user's approval.
 */
export function nextActions(plan: Pick<TripPlan, 'assumptions' | 'logistics' | 'checklist'>): NextAction[] {
  const out: NextAction[] = [];
  for (const a of plan.assumptions)
    out.push({
      id: `confirm-${a.field}`,
      kind: 'confirm',
      title: `Confirm with the user – ${label(a.field)}: ${readable(a.field, a.value)}`,
      due_by: null,
      requires_approval: false,
      refs: [a.field],
    });
  for (const t of plan.logistics.tickets.filter((x) => x.status === 'to_book'))
    out.push({
      id: `book-${t.id}`,
      kind: 'book',
      title: `Book: ${t.title}`,
      due_by: t.book_by,
      requires_approval: true,
      refs: [t.id],
    });
  const rules = new Map(data().rules.map((r) => [r.id, r]));
  for (const c of plan.checklist.filter((x) => x.rule_id))
    out.push({
      id: `arrange-${c.id}`,
      kind: 'arrange',
      title: c.title,
      due_by: null,
      // Only rules marked in the data: an adapter or a diet card costs nothing and needs no one's data.
      requires_approval: rules.get(c.rule_id!)?.approval ?? true,
      refs: [c.id],
    });
  for (const o of [...plan.logistics.flights, ...plan.logistics.stays])
    out.push({
      id: `check-price-${o.id}`,
      kind: 'check_price',
      title: `Check the current price: ${o.name}`,
      due_by: null,
      requires_approval: false,
      refs: [o.id],
    });
  return out;
}

export function projectPlan(input: PlanInput): TripPlan {
  const { brief, doc } = input;
  const dest = fieldValue(brief, 'destination');
  const party = fieldValue(brief, 'party');
  const budget = fieldValue(brief, 'budget');

  const checklist: TripPlan['checklist'] = modulesOf(doc, 'checklist').flatMap((m) =>
    m.items.map((x) => ({
      id: x.id,
      title: x.title,
      note: x.note ?? null,
      rule_id: x.rule_id ?? null,
      source_ids: x.source_ids ?? [],
    })),
  );
  const plan: Omit<TripPlan, 'next_actions'> = {
    plan_version: PLAN_VERSION,
    trip_id: input.trip_id,
    status: input.status,
    version: input.version,
    url: input.url,
    preview_url: input.preview_url ?? null,
    generated_at: input.now.toISOString(),
    trip: {
      title: doc.meta.title,
      destination: { name: dest?.name ?? doc.meta.title, countries: dest?.countries ?? [] },
      dates: doc.meta.dates,
      timezone: doc.meta.timezone ?? null,
      origin: fieldValue(brief, 'travel.origin') ?? doc.meta.origin ?? null,
      travel_mode: fieldValue(brief, 'travel.mode') ?? null,
      trip_types: fieldValue(brief, 'trip_types') ?? [],
      party: {
        adults: party?.adults ?? null,
        children_ages: party?.children.map((c) => c.age) ?? [],
        label: doc.meta.party_label ?? null,
      },
      diets: (fieldValue(brief, 'constraints.diet') ?? []).map((d) => ({
        who: d.who ?? null,
        diet: d.diet,
        note: d.note ?? null,
      })),
      budget: budget
        ? {
            level: budget.level,
            amount: budget.amount ?? null,
            currency: budget.currency ?? null,
            per: budget.per ?? null,
          }
        : null,
    },
    days: doc.days.map((d) => ({
      date: d.date,
      kind: d.kind,
      area: d.area,
      title: d.title,
      summary: plainText(d.lead),
      warning: plainOrNull(d.warn),
      fixed: d.fixed?.items.map(item) ?? [],
      variants: d.variants.map((v) => ({
        key: v.key,
        name: v.name,
        subtitle: v.sub,
        summary: plainText(v.lead),
        items: v.items.map(item),
      })),
      after: d.after?.items.map(item) ?? [],
    })),
    logistics: logistics(doc),
    checklist,
    places: doc.places.map((p) => ({
      id: p.id,
      name: p.name,
      lat: p.lat,
      lng: p.lng,
      category: p.category,
      address: p.address ?? null,
    })),
    sources: doc.sources.map((s) => ({
      id: s.id,
      title: s.title,
      url: s.url,
      accessed: s.accessed ?? null,
    })),
    assumptions: assumptions(brief),
  };
  return { ...plan, next_actions: nextActions(plan) };
}
