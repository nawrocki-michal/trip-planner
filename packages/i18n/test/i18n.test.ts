import { expect, test } from 'vitest';
import { dayMonth, formatDate, formatDateRange, plural, t, weekdayShort } from '../src/index.ts';

test('interpolation and brand', () => {
  expect(t('count.days', { n: 12 })).toBe('in 12 days');
  expect(t('brand.made_with')).toBe('Made with Trip Planner');
});

test('dates', () => {
  expect(weekdayShort('2027-02-13')).toBe('Sat');
  expect(dayMonth('2027-02-13')).toBe('13 Feb');
  expect(formatDate('2027-02-13')).toBe('13 February 2027');
  expect(formatDateRange('2027-02-13', '2027-02-20')).toBe('13–20 February 2027');
  expect(formatDateRange('2027-02-13', '2027-02-13', false)).toBe('13 February');
  expect(formatDateRange('2027-02-27', '2027-03-06')).toBe('27 February – 6 March 2027');
  expect(formatDateRange('2027-02-27', '2027-03-03', false)).toBe('27 February – 3 March');
  expect(formatDateRange('2026-12-28', '2027-01-04')).toBe('28 December 2026 – 4 January 2027');
});

test('english plural', () => {
  expect([0, 1, 2, 5].map((n) => plural(n, 'person', 'people'))).toEqual([
    'people',
    'person',
    'people',
    'people',
  ]);
  expect(plural(3, 'day', 'days', 'days')).toBe('days');
});
