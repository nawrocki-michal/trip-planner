import { describe, expect, test } from 'vitest';
import { type QuestionPayload, renderQuestion } from '../src/form.ts';

const fmt = (o: unknown) => JSON.stringify(o);

function mount(q: QuestionPayload, people = 2) {
  const r = renderQuestion(q, people);
  document.body.replaceChildren(r.node);
  return r;
}
const click = (text: string) =>
  ([...document.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement).click();
const setInput = (el: Element | null, value: string) => {
  (el as HTMLInputElement).value = value;
};

describe('questions widget form', () => {
  test('R4: origin text + mode chips → two answers', () => {
    const r = mount({
      id: 'R4',
      kind: 'single',
      fields: ['travel.origin', 'travel.mode'],
      text: 'Where are you leaving from, and how?',
      required: true,
      options: [
        { value: 'plane', label: 'samolot' },
        { value: 'car', label: 'auto' },
      ],
      formats: {
        'travel.origin': fmt({ type: 'string' }),
        'travel.mode': fmt({ type: 'string', enum: ['plane', 'car'] }),
      },
    });
    setInput(document.querySelector('input[type="text"]'), 'Poznan');
    click('auto');
    expect(r.collect()).toEqual({
      answers: [
        { field: 'travel.origin', value: 'Poznan' },
        { field: 'travel.mode', value: 'car' },
      ],
      free: [],
    });
  });

  test('dates: exact range or month only', () => {
    const q: QuestionPayload = {
      id: 'R2',
      kind: 'date_range',
      fields: ['dates'],
      text: 'When?',
      required: true,
      formats: { dates: fmt({ type: 'object' }) },
      current: [{ field: 'dates', value: { month: '2027-02', flexible: true }, status: 'assumed' }],
    };
    let r = mount(q);
    expect(r.collect().answers).toEqual([{ field: 'dates', value: { month: '2027-02', flexible: true } }]);
    r = mount(q);
    const [start, end] = document.querySelectorAll('input[type="date"]');
    setInput(start!, '2027-02-13');
    setInput(end!, '2027-02-20');
    expect(r.collect().answers).toEqual([
      { field: 'dates', value: { start: '2027-02-13', end: '2027-02-20', flexible: false } },
    ]);
  });

  test('per person: one row per adult, diet uses its own key', () => {
    const r = mount(
      {
        id: 'O1',
        kind: 'per_person',
        fields: ['constraints.diet'],
        text: 'Diet?',
        required: true,
        options: [{ value: 'celiac', label: 'celiakia' }],
        formats: {
          'constraints.diet': fmt({
            type: 'array',
            items: { type: 'object', properties: { who: {}, diet: { enum: ['celiac'] } } },
          }),
        },
      },
      4,
    );
    expect(document.querySelectorAll('.row')).toHaveLength(4);
    setInput(document.querySelector('.row input'), 'Kasia');
    (document.querySelector('.row .opt') as HTMLButtonElement).click();
    expect(r.collect().answers).toEqual([
      { field: 'constraints.diet', value: [{ who: 'Kasia', diet: 'celiac' }] },
    ]);
  });

  test('"nie wiem" answers every field of the question with dont_know', () => {
    const r = mount({
      id: 'T-SKI-3',
      kind: 'text',
      fields: ['ski.pass'],
      text: 'Ski pass?',
      required: true,
      formats: { 'ski.pass': fmt({ type: 'string' }) },
    });
    (document.querySelector('.dk input') as HTMLInputElement).checked = true;
    expect(r.collect().answers).toEqual([{ field: 'ski.pass', dont_know: true }]);
  });

  test('the destination typed in the form is saved, not sent to the chat', () => {
    const r = mount({
      id: 'R1',
      kind: 'text',
      fields: ['destination'],
      text: 'Where are you going?',
      required: true,
      formats: { destination: fmt({ type: 'object' }) },
    });
    setInput(document.querySelector('input[type="text"]'), ' Dominican Republic ');
    expect(r.collect()).toEqual({
      answers: [{ field: 'destination', value: { name: 'Dominican Republic' } }],
      free: [],
    });
  });

  test('beach days: two numbers make one value', () => {
    const r = mount({
      id: 'T-BEACH-1',
      kind: 'text',
      fields: ['beach.split'],
      text: 'How many beach days, and how many for day trips?',
      required: true,
      formats: { 'beach.split': fmt({ type: 'object' }) },
    });
    const [beach, trips] = document.querySelectorAll('input[type="number"]');
    setInput(beach!, '6');
    expect(r.collect().answers).toEqual([]); // both needed
    setInput(trips!, '1');
    expect(r.collect().answers).toEqual([{ field: 'beach.split', value: { beach_days: 6, trip_days: 1 } }]);
  });

  test('only pasted bookings go to the chat as text', () => {
    const r = mount({
      id: 'M1',
      kind: 'list',
      fields: ['bookings'],
      text: 'Got booking confirmations? Paste them.',
      required: false,
      formats: { bookings: fmt({ type: 'array' }) },
    });
    setInput(document.querySelector('textarea'), 'Flight LO 123, 3.07, 6:40');
    expect(r.collect()).toEqual({
      answers: [],
      free: ['Got booking confirmations? Paste them. Flight LO 123, 3.07, 6:40'],
    });
  });

  test('user text is never interpreted as markup', () => {
    mount({
      id: 'S2',
      kind: 'text',
      fields: ['style.day_start'],
      text: '<img src=x onerror=alert(1)>',
      required: false,
      formats: { 'style.day_start': fmt({ type: 'string' }) },
    });
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('h3')!.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});
