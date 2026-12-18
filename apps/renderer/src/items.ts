import { h, rich, s } from '@trip-planner/dom';
import { t } from '@trip-planner/i18n';
import type { Chip, Elevation, Item, Place } from '@trip-planner/schema';
import type { RenderContext } from './context.ts';
import { navigateUrl } from './modules/places.ts';

export function chip(c: Chip): HTMLElement {
  return h('span', { class: c.kind === 'blue' ? 'pis' : `pis ${c.kind}` }, c.label);
}

/** Under a plan item that points at a place: "Directions" and the video it came from. */
function placeLinks(place: Place): HTMLElement {
  const insp = place.inspirations[0];
  return h(
    'div',
    { class: 'chips' },
    h(
      'a',
      { class: 'pis info', href: navigateUrl(place), target: '_blank', rel: 'noopener noreferrer' },
      t('places.navigate'),
    ),
    insp
      ? h(
          'a',
          { class: 'pis info', href: insp.url, target: '_blank', rel: 'noopener noreferrer' },
          t('places.source'),
        )
      : null,
  );
}

export function itemList(items: Item[], ctx?: Pick<RenderContext, 'doc'>): HTMLElement {
  const places = new Map((ctx?.doc.places ?? []).map((p) => [p.id, p]));
  return h(
    'ul',
    { class: 'items' },
    items.map((it, i) => {
      const place = it.place_id ? places.get(it.place_id) : undefined;
      return h(
        'li',
        { style: { '--i': String(i) } },
        h('span', { class: 't' }, it.time ?? ''),
        h(
          'div',
          { class: 'x' },
          rich(it.text),
          it.chips?.length ? h('div', { class: 'chips' }, it.chips.map(chip)) : null,
          place ? placeLinks(place) : null,
        ),
      );
    }),
  );
}

export function elevation(e: Elevation): HTMLElement {
  const up = e.direction === 'up';
  const curve = up ? 'M6 44 C 60 30, 80 10, 114 8' : 'M6 8 C 40 10, 60 30, 114 44';
  const area = `${curve} L114 50 L6 50 Z`;
  const prefix = e.up_to ? t('elev.up_to') : '';
  return h(
    'div',
    { class: up ? 'elev up' : 'elev', 'aria-label': t('elev.aria', { m: e.drop_m }) },
    s(
      'svg',
      { viewBox: '0 0 120 52', 'aria-hidden': 'true' },
      s('path', { class: 'ar', d: area }),
      s('path', { class: 'ln', d: curve }),
      s('circle', { class: 'dot', cx: '6', cy: up ? '44' : '8', r: '4' }),
      s('circle', { class: 'dot', cx: '114', cy: up ? '8' : '44', r: '4' }),
      s('circle', { class: 'skier', r: '3.5' }),
    ),
    h(
      'div',
      { class: 'nums' },
      h('b', null, t(up ? 'elev.up' : 'elev.down', { prefix, m: e.drop_m })),
      h('span', null, `${e.title}: ${e.from} → ${e.to}`),
    ),
  );
}
