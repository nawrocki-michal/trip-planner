import { h, rich } from '@trip-planner/dom';
import { dayMonth, t, weekdayShort } from '@trip-planner/i18n';
import type { ModuleOf, Place } from '@trip-planner/schema';
import type { ModuleView, RenderContext } from '../context.ts';

/** OSM-based vector tiles without an API key (OpenFreeMap). */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

export function navigateUrl(p: Pick<Place, 'lat' | 'lng' | 'name'>): string {
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('destination', `${p.lat},${p.lng}`);
  return u.toString();
}

/** Days whose plan mentions the place, e.g. "Sob 13.02". */
function daysUsing(ctx: RenderContext, placeId: string): string[] {
  return ctx.doc.days
    .filter((d) =>
      [...d.variants.flatMap((v) => v.items), ...(d.fixed?.items ?? []), ...(d.after?.items ?? [])].some(
        (it) => it.place_id === placeId,
      ),
    )
    .map((d) => `${weekdayShort(d.date)} ${dayMonth(d.date)}`);
}

async function mountMap(el: HTMLElement, places: Place[], ctx: RenderContext): Promise<void> {
  const msg = h('div', { class: 'msg' }, t('places.map_loading'));
  el.appendChild(msg);
  if (!navigator.onLine) {
    msg.textContent = t('places.map_offline');
    return;
  }
  try {
    const [maplibregl, worker] = await Promise.all([
      import('maplibre-gl'),
      // The worker is a self-contained module; Vite copies it and gives us its URL.
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ]);
    maplibregl.setWorkerUrl(worker.default);
    const map = new maplibregl.Map({
      container: el,
      style: MAP_STYLE_URL,
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    const bounds = new maplibregl.LngLatBounds();
    for (const p of places) {
      bounds.extend([p.lng, p.lat]);
      const popup = new maplibregl.Popup({ offset: 14 }).setDOMContent(
        h(
          'div',
          null,
          h('strong', null, p.name),
          h('br'),
          h(
            'a',
            { href: navigateUrl(p), target: '_blank', rel: 'noopener noreferrer' },
            t('places.navigate'),
          ),
        ),
      );
      new maplibregl.Marker({
        color: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      })
        .setLngLat([p.lng, p.lat])
        .setPopup(popup)
        .addTo(map);
    }
    map.on('load', () => msg.remove());
    map.fitBounds(bounds, { padding: 40, maxZoom: 15, animate: !ctx.reduceMotion });
  } catch {
    msg.textContent = t('places.map_offline');
  }
}

export function placesView(mod: ModuleOf<'places'>, ctx: RenderContext): ModuleView {
  const places = ctx.doc.places;
  const mapEl = h('div', { class: 'map' });
  let started = false;
  const io = new IntersectionObserver((entries) => {
    if (!started && entries.some((e) => e.isIntersecting)) {
      started = true;
      io.disconnect();
      void mountMap(mapEl, places, ctx);
    }
  });
  io.observe(mapEl);

  return {
    nodes: [
      mapEl,
      h(
        'div',
        { class: 'card' },
        h('h3', null, mod.title ?? t('places.title')),
        places.map((p) => {
          const insp = p.inspirations[0];
          const used = daysUsing(ctx, p.id);
          return h(
            'div',
            { class: 'place' },
            insp?.thumbnail_url
              ? h('img', { src: insp.thumbnail_url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })
              : h('div', { class: 'ph', 'aria-hidden': 'true' }, p.name.slice(0, 1)),
            h(
              'div',
              null,
              h('strong', null, p.name),
              p.address ? h('div', { class: 'meta' }, p.address) : null,
              p.note ? h('div', { class: 'meta' }, rich(p.note)) : null,
              used.length
                ? h('div', { class: 'meta' }, t('places.in_plan', { days: used.join(', ') }))
                : null,
              insp
                ? h(
                    'a',
                    { class: 'insp', href: insp.url, target: '_blank', rel: 'noopener noreferrer' },
                    t('places.source'),
                    insp.author ? ` (@${insp.author})` : null,
                  )
                : null,
            ),
            h(
              'a',
              { class: 'btn', href: navigateUrl(p), target: '_blank', rel: 'noopener noreferrer' },
              t('places.navigate'),
            ),
          );
        }),
      ),
    ],
  };
}
