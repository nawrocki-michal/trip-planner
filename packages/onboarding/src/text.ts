import { formatDateRange } from '@trip-planner/i18n';
import { type Brief, COUNTRIES, type FieldId, type FieldStatus } from '@trip-planner/schema';
import { completeness, questionForField, requiredFields } from './brief.ts';
import { data, type OnboardingData } from './data.ts';
import type { NextQuestions } from './engine.ts';
import type { Trap } from './rules.ts';

/** Plain-text renderings for hosts without MCP Apps (onboarding §15). */

const STATUS_LABEL: Record<FieldStatus, string> = {
  confirmed: 'confirmed',
  inferred: 'inferred – to confirm',
  assumed: 'assumption',
  unknown: 'missing',
};
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function optionLabel(field: FieldId, v: unknown, d: OnboardingData): string {
  const q = questionForField(field, d);
  return q?.options?.find((o) => o.value === v)?.label.en ?? String(v);
}

export function formatValue(field: FieldId, value: unknown, d: OnboardingData = data()): string {
  const v = value as Record<string, unknown> & unknown[];
  switch (field) {
    case 'destination': {
      const countries = (v.countries as string[] | undefined)?.map((c) => COUNTRIES[c]?.name ?? c).join(', ');
      return countries ? `${v.name} (${countries})` : String(v.name);
    }
    case 'dates': {
      if (v.start && v.end) return formatDateRange(v.start as string, v.end as string);
      const [y, m] = String(v.month).split('-');
      const len = v.length_days ? `, about ${count(Number(v.length_days), 'day', 'days')}` : '';
      return `${MONTHS[Number(m) - 1]} ${y}${len} (exact dates to be decided)`;
    }
    case 'party': {
      const adults = Number(v.adults);
      const kids = (v.children as { age: number }[]) ?? [];
      const a = count(adults, 'adult', 'adults');
      return kids.length ? `${a}, kids aged ${kids.map((k) => k.age).join(', ')}` : a;
    }
    case 'stays': {
      const bases = (v.bases as { name: string; town?: string }[]).map((b) =>
        b.town ? `${b.name}, ${b.town}` : b.name,
      );
      return `${optionLabel('stays', v.status, d)}${bases.length ? `: ${bases.join('; ')}` : ''}`;
    }
    case 'budget': {
      const level = optionLabel('budget', v.level, d);
      if (!v.amount) return level;
      const amount = `${Number(v.amount).toLocaleString('en-GB')} ${v.currency ?? 'PLN'}`;
      const per = v.per === 'person' ? ' per person' : v.per === 'day' ? ' per day' : '';
      return `${amount}${per} (${level})`;
    }
    case 'constraints.diet':
      return v.length
        ? (v as unknown as { who?: string; diet: string; note?: string }[])
            .map(
              (x) =>
                `${x.who ? `${x.who}: ` : ''}${optionLabel(field, x.diet, d)}${x.note ? ` (${x.note})` : ''}`,
            )
            .join('; ')
        : 'none';
    case 'travel.transit_countries':
      return v.length ? (v as unknown as string[]).map((c) => COUNTRIES[c]?.name ?? c).join(', ') : 'none';
    case 'beach.split': {
      const beach = Number(v.beach_days);
      const trips = Number(v.trip_days);
      return `${count(beach, 'beach day', 'beach days')}, ${count(trips, 'day', 'days')} for excursions`;
    }
  }
  if (Array.isArray(value)) {
    if (!value.length) return 'none';
    return value
      .map((x) =>
        x && typeof x === 'object' && 'value' in x
          ? `${(x as { who?: string }).who ? `${(x as { who?: string }).who}: ` : ''}${optionLabel(field, (x as { value: unknown }).value, d)}`
          : x && typeof x === 'object'
            ? Object.values(x).join(' ')
            : optionLabel(field, x, d),
      )
      .join('; ');
  }
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (value && typeof value === 'object')
    return Object.values(value)
      .filter((x) => x !== '')
      .join(', ');
  return optionLabel(field, value, d);
}

export function questionsText(n: NextQuestions): string {
  const head = `Stage: ${n.stage} · completeness ${n.completeness}%`;
  if (!n.questions.length) return `${head}\n${n.instruction}`;
  const lines = n.questions.map((q, i) => {
    const opts = q.options ? ` (${q.options.map((o) => o.label).join(' / ')})` : '';
    const now = q.current?.length
      ? ` [now: ${q.current.map((c) => `${formatValue(c.field, c.value)} – ${STATUS_LABEL[c.status as FieldStatus]}`).join('; ')}]`
      : '';
    const hint = q.hint ? ` – ${q.hint}` : '';
    const again =
      q.asked_before >= 2 && q.required
        ? ' (asked several times already – briefly explain why the plan needs it)'
        : '';
    return `${i + 1}. ${q.text}${opts}${hint}${now}${again}  {id: ${q.id}, fields: ${q.fields.join(', ')}}`;
  });
  return `${head}\n${n.instruction}\n\n${lines.join('\n')}`;
}

export function briefText(brief: Brief, traps: Trap[], d: OnboardingData = data()): string {
  const req = new Set(requiredFields(brief, d));
  const fields = (Object.keys(d.fieldLabels) as FieldId[]).filter((id) => req.has(id) || brief.fields[id]);
  const lines = fields.map((id) => {
    const f = brief.fields[id];
    const label = d.fieldLabels[id]!.en;
    if (!f || f.status === 'unknown')
      return `- ${label}: — (${STATUS_LABEL.unknown}${req.has(id) ? ', required' : ''})`;
    return `- ${label}: ${formatValue(id, f.value, d)} (${STATUS_LABEL[f.status]}${f.needs_confirmation ? ', to confirm' : ''})`;
  });
  const trapLines = traps.map((t) => `- ${t.title}${t.note ? ` – ${t.note}` : ''}`);
  return [
    `Brief · stage: ${brief.stage} · completeness ${completeness(brief, d)}%`,
    ...lines,
    ...(trapLines.length
      ? ['', 'Traps and things to sort out (they go on the checklist):', ...trapLines]
      : []),
  ].join('\n');
}
