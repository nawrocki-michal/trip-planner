import { en, type MessageKey } from './locales/en.ts';

export type { MessageKey };
export type Locale = 'en';

const CATALOGS: Record<Locale, Record<MessageKey, string>> = { en };

export const BRAND = en['brand.name'];

/** All user-facing strings go through t(); components never inline UI text. */
export function t(
  key: MessageKey,
  params: Record<string, string | number> = {},
  locale: Locale = 'en',
): string {
  const msg = CATALOGS[locale][key] ?? key;
  return msg.replace(/\{(\w+)\}/g, (_, k: string) =>
    k in params ? String(params[k]) : k === 'brand' ? BRAND : `{${k}}`,
  );
}

export function hasKey(key: string): key is MessageKey {
  return key in en;
}

/** Field values in data (e.g. a localised question) use `{ en: "…" }` maps. */
export type Localized = Partial<Record<Locale, string>> & { en: string };
export function tl(value: Localized, _locale: Locale = 'en'): string {
  return value.en;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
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
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

/** Parses YYYY-MM-DD as a calendar date (no time zone shifts). */
export function parseISODate(iso: string): { y: number; m: number; d: number; weekday: number } {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, weekday };
}

/** "Sat" */
export function weekdayShort(iso: string, _locale: Locale = 'en'): string {
  return WEEKDAYS[parseISODate(iso).weekday]!;
}

/** "13 Feb" */
export function dayMonth(iso: string): string {
  const { m, d } = parseISODate(iso);
  return `${d} ${MONTHS_SHORT[m - 1]}`;
}

/** "13–20 February 2027", "27 February – 6 March 2027", "13 February" (single day, no year). */
export function formatDateRange(start: string, end: string, withYear = true): string {
  const a = parseISODate(start);
  const b = parseISODate(end);
  const year = withYear ? ` ${b.y}` : '';
  if (a.y === b.y && a.m === b.m)
    return a.d === b.d ? `${a.d} ${MONTHS[a.m - 1]}${year}` : `${a.d}–${b.d} ${MONTHS[a.m - 1]}${year}`;
  const ay = a.y !== b.y && withYear ? ` ${a.y}` : '';
  return `${a.d} ${MONTHS[a.m - 1]}${ay} – ${b.d} ${MONTHS[b.m - 1]}${year}`;
}

/** "13 February 2027" */
export function formatDate(iso: string): string {
  const { y, m, d } = parseISODate(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/**
 * English plural: 1 person, 2 people. The signature keeps a third form for
 * compatibility with callers written for languages with more plural forms; it is ignored.
 */
export function plural(n: number, one: string, other: string, _many?: string): string {
  return n === 1 ? one : other;
}
