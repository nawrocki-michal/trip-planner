import { h, rich } from '@trip-planner/dom';
import { formatDate, t } from '@trip-planner/i18n';
import type { ModuleOf, ModuleType } from '@trip-planner/schema';
import type { ModuleView, RenderContext } from '../context.ts';
import { placesView } from './places.ts';

type Component<T extends ModuleType> = (mod: ModuleOf<T>, ctx: RenderContext) => ModuleView;

function checklist(mod: ModuleOf<'checklist'>, ctx: RenderContext): ModuleView {
  const key = `check:${mod.id}`;
  const done: Record<string, boolean> = ctx.store.get(key, {});
  const lead = h('p');
  const bar = h('i');
  const card = h('div', { class: 'card' });
  const render = (focusId?: string) => {
    card.replaceChildren(
      ...mod.items.map((it) => {
        const id = `c-${mod.id}-${it.id}`;
        return h(
          'label',
          { class: done[it.id] ? 'check done' : 'check', for: id },
          h('input', {
            type: 'checkbox',
            id,
            checked: Boolean(done[it.id]),
            on: {
              change: (ev) => {
                const checked = (ev.target as HTMLInputElement).checked;
                done[it.id] = checked;
                ctx.store.set(key, done);
                render(id);
                if (checked && mod.items.every((x) => done[x.id])) {
                  ctx.burst();
                  ctx.toast(t('checklist.all_done'));
                }
              },
            },
          }),
          h('span', { class: 'lbl' }, it.title, it.note ? h('small', null, it.note) : null),
        );
      }),
    );
    const n = mod.items.filter((x) => done[x.id]).length;
    bar.style.width = `${(n / mod.items.length) * 100}%`;
    lead.textContent = t('checklist.progress', { n, total: mod.items.length });
    if (focusId) document.getElementById(focusId)?.focus();
  };
  render();
  return {
    lead,
    nodes: [
      h('div', { class: 'progress', 'aria-hidden': 'true' }, bar),
      card,
      h('p', { class: 'note' }, t('checklist.local_note')),
    ],
  };
}

function food(mod: ModuleOf<'food'>): ModuleView {
  const nodes = [];
  if (mod.venues) {
    nodes.push(
      h(
        'div',
        { class: 'card' },
        h('h3', null, mod.venues.title ?? t('food.venues')),
        h(
          'ul',
          { class: 'items' },
          mod.venues.items.map((v, i) =>
            h(
              'li',
              { style: { '--i': String(i) } },
              h('span', { class: 't' }, v.meta ?? ''),
              h(
                'div',
                { class: 'x' },
                h(
                  'strong',
                  null,
                  v.url
                    ? h('a', { href: v.url, target: '_blank', rel: 'noopener noreferrer' }, v.name)
                    : v.name,
                ),
                v.note ? [h('br'), rich(v.note)] : null,
              ),
            ),
          ),
        ),
      ),
    );
  }
  if (mod.safe || mod.avoid) {
    nodes.push(
      h(
        'div',
        { class: 'card' },
        h('h3', null, mod.title ?? t('food.order')),
        mod.safe
          ? [h('div', null, h('span', { class: 'pis ok' }, t('food.safe'))), h('p', null, rich(mod.safe))]
          : null,
        mod.avoid
          ? [h('div', null, h('span', { class: 'pis red' }, t('food.avoid'))), h('p', null, rich(mod.avoid))]
          : null,
      ),
    );
  }
  return { nodes };
}

function phrases(mod: ModuleOf<'phrases'>, ctx: RenderContext): ModuleView {
  const selectText = (el: Element) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    ctx.toast(t('phrases.selected'));
  };
  return {
    nodes: [
      h(
        'div',
        { class: 'card' },
        h('h3', null, mod.title ?? t('phrases.title')),
        h(
          'div',
          null,
          mod.items.map((p) => {
            const text = h('div', { class: 'it', lang: p.lang }, p.text);
            return h(
              'div',
              { class: 'phrase' },
              h('div', null, text, h('div', { class: 'pl' }, p.translation)),
              h(
                'button',
                {
                  class: 'btn',
                  type: 'button',
                  on: {
                    click: () => {
                      try {
                        navigator.clipboard.writeText(p.text).then(
                          () => ctx.toast(t('phrases.copied')),
                          () => selectText(text),
                        );
                      } catch {
                        selectText(text);
                      }
                    },
                  },
                },
                t('phrases.copy'),
              ),
            );
          }),
        ),
      ),
    ],
  };
}

function infoCards(mod: ModuleOf<'info_cards'>): ModuleView {
  return {
    nodes: mod.cards.map((c) =>
      h(
        'div',
        { class: 'card' },
        c.title ? h('h3', null, c.title) : null,
        c.stats
          ? h(
              'div',
              { class: 'two' },
              c.stats.map((st) => h('div', null, h('b', null, st.value), h('span', null, st.label))),
            )
          : null,
        c.body?.map((p) => h('p', null, rich(p))),
        c.bullets
          ? h(
              'ul',
              { class: 'list' },
              c.bullets.map((b) => h('li', null, rich(b))),
            )
          : null,
        c.warn ? h('p', { class: 'warn' }, rich(c.warn)) : null,
      ),
    ),
  };
}

function route(mod: ModuleOf<'route'>): ModuleView {
  return {
    nodes: mod.legs.map((leg, i) =>
      h(
        'div',
        { class: 'card' },
        h('h3', null, leg.title ?? (i === 0 ? (mod.title ?? t('route.title')) : t('route.title'))),
        h('p', null, `${leg.waypoints.join(' → ')}.`, leg.summary ? [' ', rich(leg.summary)] : null),
        leg.notes?.length
          ? h(
              'ul',
              { class: 'list' },
              leg.notes.map((n) => h('li', null, rich(n))),
            )
          : null,
      ),
    ),
  };
}

function tickets(mod: ModuleOf<'tickets'>): ModuleView {
  const sorted = [...mod.items].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
  return {
    nodes: [
      h(
        'div',
        { class: 'card' },
        h('h3', null, mod.title ?? t('tickets.title')),
        sorted.map((x) =>
          h(
            'div',
            { class: 'ticket' },
            h(
              'div',
              null,
              h('strong', null, x.title),
              h(
                'div',
                { class: 'meta' },
                [
                  x.date ? formatDate(x.date) : null,
                  x.time ?? null,
                  x.price ?? null,
                  x.status === 'to_book' && x.book_by
                    ? t('tickets.book_by', { date: formatDate(x.book_by) })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · '),
              ),
              x.note ? h('div', { class: 'meta' }, rich(x.note)) : null,
            ),
            h(
              'div',
              null,
              h(
                'span',
                { class: x.status === 'booked' ? 'pis ok' : 'pis info' },
                t(x.status === 'booked' ? 'tickets.booked' : 'tickets.to_book'),
              ),
              x.url
                ? [
                    ' ',
                    h(
                      'a',
                      { class: 'btn', href: x.url, target: '_blank', rel: 'noopener noreferrer' },
                      t('tickets.open'),
                    ),
                  ]
                : null,
            ),
          ),
        ),
      ),
    ],
  };
}

function offers(mod: ModuleOf<'offers'>): ModuleView {
  const nodes = [];
  if (mod.budget) {
    nodes.push(
      h(
        'div',
        { class: 'card' },
        h('h3', null, mod.title ?? t('offers.budget')),
        h(
          'div',
          { class: 'two' },
          h('div', null, h('b', null, mod.budget.estimate), h('span', null, t('offers.estimate'))),
          mod.budget.limit
            ? h('div', null, h('b', null, mod.budget.limit), h('span', null, t('offers.limit')))
            : null,
        ),
        mod.budget.note ? h('p', null, rich(mod.budget.note)) : null,
      ),
    );
  }
  for (const section of mod.sections) {
    nodes.push(
      h(
        'div',
        { class: 'card' },
        h('h3', null, section.title ?? t(`offers.${section.kind}`)),
        section.items.map((x) =>
          h(
            'div',
            { class: 'ticket offer' },
            h(
              'div',
              null,
              h('strong', null, x.name),
              x.area ? h('div', { class: 'meta' }, x.area) : null,
              x.note ? h('div', { class: 'meta' }, rich(x.note)) : null,
            ),
            x.price || x.url
              ? h(
                  'div',
                  { class: 'acts' },
                  x.price ? h('span', { class: 'pis info' }, x.price) : null,
                  x.url
                    ? h(
                        'a',
                        { class: 'btn', href: x.url, target: '_blank', rel: 'noopener noreferrer' },
                        t('offers.open'),
                      )
                    : null,
                )
              : null,
          ),
        ),
      ),
    );
  }
  nodes.push(h('p', { class: 'note' }, t('offers.note')));
  return { nodes };
}

function sources(mod: ModuleOf<'sources'>, ctx: RenderContext): ModuleView {
  const updated = ctx.doc.meta.updated_at;
  return {
    nodes: [
      h(
        'div',
        { class: 'card' },
        h('h3', null, mod.title ?? t('sources.title')),
        h(
          'ul',
          { class: 'list small' },
          ctx.doc.sources.map((src) =>
            h('li', null, h('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer' }, src.title)),
          ),
        ),
        updated
          ? h('p', { class: 'note' }, t('brand.updated', { date: formatDate(updated.slice(0, 10)) }))
          : null,
      ),
    ],
  };
}

/** One component per module type; the compiler enforces completeness. */
export const COMPONENTS: { [K in ModuleType]: Component<K> } = {
  checklist,
  food,
  phrases,
  info_cards: infoCards,
  route,
  tickets,
  offers,
  sources,
  places: placesView,
};

export function renderModule<T extends ModuleType>(mod: ModuleOf<T>, ctx: RenderContext): ModuleView {
  return (COMPONENTS[mod.type] as Component<T>)(mod, ctx);
}
