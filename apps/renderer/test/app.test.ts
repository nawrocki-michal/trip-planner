import { TripDocument } from '@trip-planner/schema';
import { beforeEach, describe, expect, test } from 'vitest';
import kronplatz from '../../../fixtures/kronplatz-2027.trip.json' with { type: 'json' };
import lizbona from '../../../fixtures/lizbona-2027.trip.json' with { type: 'json' };
import { countdownText, defaultDay, renderApp } from '../src/app.ts';

const FIXTURES: Record<string, unknown> = {
  'kronplatz-2027.trip.json': kronplatz,
  'lizbona-2027.trip.json': lizbona,
};
const load = (name: string) => TripDocument.parse(structuredClone(FIXTURES[name]));

function mount(doc = load('kronplatz-2027.trip.json'), today = '2026-10-24') {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  renderApp(root, doc, { slug: 'kp-test', today, siteUrl: 'https://trip-planner.example' });
  return root;
}

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
});

describe('plan', () => {
  test('day strip, default day and variants', () => {
    mount();
    expect($$('.strip .day')).toHaveLength(7);
    expect($('.day[aria-selected="true"]').id).toBe('d-2027-02-14');
    expect($('.dayhead .area').textContent).toBe('Sun 14 Feb · Kronplatz');
    expect($$('.seg button').map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect($('.elev .nums b').textContent).toBe('up to 1302 m down');

    $('#var-C').click();
    expect($('.card h3').textContent).toBe('Option C: Gitschberg');
    expect(JSON.parse(localStorage.getItem('kp-test:vars')!)).toEqual({ '2027-02-14': 'C' });
  });

  test('variant elevation overrides the day profile', () => {
    const doc = load('kronplatz-2027.trip.json');
    const e = doc.days.find((d) => d.date === '2027-02-17')!.variants[2]!.elevation!;
    mount(doc);
    $('#d-2027-02-17').click();
    expect($('.elev')).toBeNull();
    $('#var-C').click();
    expect($('.elev .nums span').textContent).toBe(`${e.title}: ${e.from} → ${e.to}`);
  });

  test('today is selected and marked during the trip', () => {
    mount(undefined, '2027-02-16');
    expect($('.day[aria-selected="true"]').id).toBe('d-2027-02-16');
    expect($('#d-2027-02-16 .today').textContent).toBe('today');
    expect($('#count').textContent).toBe("you're there");
  });

  test('chips and rich text render as elements, not markup', () => {
    const doc = load('kronplatz-2027.trip.json');
    mount(doc);
    const li = $$('.items li')[1]!;
    const bold = /\*\*(.+?)\*\*/.exec(doc.days[1]!.variants[0]!.items[1]!.text)![1];
    expect(li.querySelector('strong')!.textContent).toBe(bold);
    expect(li.querySelector('.pis')!.className).toBe('pis');
  });
});

describe('modules', () => {
  test('tabs follow the document', () => {
    const doc = load('kronplatz-2027.trip.json');
    mount(doc);
    expect($$('nav .tab').map((t) => t.textContent)).toEqual(['Plan', ...doc.tabs!.map((x) => x.label)]);
    $('#t-info').click();
    expect($('#v-info').hidden).toBe(false);
    expect($('#v-plan').hidden).toBe(true);
    expect($$('#v-info .two div')).toHaveLength(4);
    expect($$('#v-info .list.small li')).toHaveLength(11);
  });

  test('checklist progress persists per trip', () => {
    mount();
    expect($('#v-lista .dayhead p').textContent).toBe('0 of 9 done');
    const box = $('#c-przed-wyjazdem-oc') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect($('#v-lista .dayhead p').textContent).toBe('1 of 9 done');
    expect(JSON.parse(localStorage.getItem('kp-test:check:przed-wyjazdem')!)).toEqual({ oc: true });
    mount();
    expect($('#v-lista .dayhead p').textContent).toBe('1 of 9 done');
  });

  test('food tab: venues, safe/avoid, phrases, shopping', () => {
    const doc = load('kronplatz-2027.trip.json');
    mount(doc);
    const food = doc.modules.find((m) => m.id === 'jedzenie')!;
    const shopping = doc.modules.find((m) => m.id === 'zakupy')!;
    const cards = $$('#v-jedzenie .card h3').map((h) => h.textContent);
    expect(cards).toEqual([
      food.type === 'food' ? (food.venues?.title ?? 'Where to eat') : '',
      'What to order',
      'Phrases',
      shopping.type === 'info_cards' ? shopping.cards[0]!.title : '',
    ]);
    expect($$('#v-jedzenie .phrase')).toHaveLength(4);
    expect($('#v-jedzenie .phrase .it').getAttribute('lang')).toBe('it');
  });
});

describe('second fixture (Lisbon) renders with the same code', () => {
  test('single variant, fixed points, place links, tickets and phrases', () => {
    const doc = load('lizbona-2027.trip.json');
    mount(doc, '2027-05-06');
    expect($$('nav .tab').map((t) => t.textContent)).toEqual(['Plan', ...doc.tabs!.map((x) => x.label)]);
    expect($('.day[aria-selected="true"]').id).toBe('d-2027-05-06');
    expect($('.seg')).toBeNull();
    const first = doc.days[0]!;
    expect($$('#dayPanel .card h3').map((h) => h.textContent)).toEqual([
      first.fixed!.title,
      first.variants[0]!.name,
    ]);
    $('#d-2027-05-07').click();
    const nav = $('#dayPanel a.pis.info') as HTMLAnchorElement;
    expect(nav.href).toContain('google.com/maps/dir/');
    expect($$('#v-bilety .ticket')).toHaveLength(3);
    const tickets = doc.modules.find((m) => m.type === 'tickets')!;
    const titles = tickets.type === 'tickets' ? tickets.items.map((x) => x.title) : [];
    expect(
      $$('#v-bilety .ticket strong')
        .map((s) => s.textContent)
        .sort(),
    ).toEqual(titles.sort());
    expect($$('#v-zwroty .phrase')).toHaveLength(4);
  });
});

describe('safety', () => {
  test('model content cannot inject markup or unsafe links', () => {
    const doc = load('kronplatz-2027.trip.json');
    // Bypass schema validation on purpose: the renderer must be safe on its own.
    doc.days[1]!.variants[0]!.items[0]!.text =
      '<img src=x onerror="window.pwned=1"> [x](javascript:alert(1))';
    doc.meta.title = '<script>window.pwned=1</script>';
    mount(doc);
    expect(document.querySelector('img[src=x]')).toBeNull();
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
    expect($('h1').textContent).toBe('<script>window.pwned=1</script>');
  });

  test('no innerHTML / insertAdjacentHTML in renderer sources', () => {
    const sources = import.meta.glob<string>('../src/**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    expect(Object.keys(sources).length).toBeGreaterThan(5);
    for (const src of Object.values(sources))
      expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });
});

describe('countdown and defaults', () => {
  const doc = load('kronplatz-2027.trip.json');
  test.each([
    ['2027-02-01', 'in 12 days', false],
    ['2027-02-12', 'we leave tomorrow', false],
    ['2027-02-13', "you're there", false],
    ['2027-02-20', 'Plan your next trip', true],
  ])('%s → %s', (today, text, after) => {
    expect(countdownText(doc, today)).toEqual({ text, after });
  });

  test('after the trip the countdown links to the landing with a source param', () => {
    mount(undefined, '2027-03-01');
    const a = $('a#count') as HTMLAnchorElement;
    expect(a.href).toBe('https://trip-planner.example/?src=trip_countdown&t=kp-test');
  });

  test('default day skips travel days before the trip', () => {
    expect(defaultDay(doc.days, '2026-10-24')).toBe('2027-02-14');
  });
});
