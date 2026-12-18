import { h, replace, replay, rich } from '@trip-planner/dom';
import { dayMonth, t, weekdayShort } from '@trip-planner/i18n';
import type { Day, Tab, TripDocument } from '@trip-planner/schema';
import { themeCss } from '@trip-planner/theme';
import type { RenderContext } from './context.ts';
import { icon } from './icons.ts';
import { elevation, itemList } from './items.ts';
import { renderModule } from './modules/index.ts';
import { mountScene } from './scenes/index.ts';
import { createStore } from './store.ts';

export interface AppOptions {
  slug: string;
  /** Override "today" (tests, previews). */
  today?: string;
  /** Landing page used by the footer and the post-trip CTA. */
  siteUrl: string;
  track?: RenderContext['track'];
}

export function isoToday(timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

export function countdownText(doc: TripDocument, today: string): { text: string; after: boolean } {
  const days = dayDiff(doc.meta.dates.start, today);
  if (days > 1) return { text: t('count.days', { n: days }), after: false };
  if (days === 1) return { text: t('count.tomorrow'), after: false };
  if (today < doc.meta.dates.end) return { text: t('count.during'), after: false };
  return { text: t('brand.cta'), after: true };
}

/** Today if it is a trip day, otherwise the first day that is not a travel day. */
export function defaultDay(days: Day[], today: string): string {
  return (days.find((d) => d.date === today) ?? days.find((d) => d.kind !== 'travel') ?? days[0]!).date;
}

export function ctaUrl(siteUrl: string, slug: string, placement: 'footer' | 'countdown'): string {
  const u = new URL(siteUrl);
  u.searchParams.set('src', `trip_${placement}`);
  u.searchParams.set('t', slug);
  return u.toString();
}

export function renderApp(root: HTMLElement, doc: TripDocument, opts: AppOptions): void {
  const store = createStore(opts.slug);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const today = opts.today ?? isoToday(doc.meta.timezone);

  const style = document.createElement('style');
  style.textContent = themeCss(doc.theme.palette, doc.theme.scene);
  document.head.appendChild(style);
  document.title = doc.meta.title;

  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const toast = (msg: string) => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 1800);
  };
  const burst = () => {
    if (reduceMotion) return;
    const b = h('div', { class: 'burst' });
    for (let i = 0; i < 40; i++) {
      const size = `${5 + Math.random() * 7}px`;
      b.appendChild(
        h('i', {
          style: {
            left: `${Math.random() * 100}%`,
            '--dx': `${Math.random() * 120 - 60}px`,
            'animation-delay': `${Math.random() * 0.5}s`,
            width: size,
            height: size,
          },
        }),
      );
    }
    document.body.appendChild(b);
    setTimeout(() => b.remove(), 2600);
  };
  const ctx: RenderContext = {
    doc,
    slug: opts.slug,
    store,
    todayISO: today,
    reduceMotion,
    toast,
    burst,
    track: opts.track ?? (() => {}),
  };

  // Hero
  const canvas = h('canvas', { id: 'sky', 'aria-hidden': 'true' });
  const cd = countdownText(doc, today);
  const count = cd.after
    ? h(
        'a',
        {
          class: 'count',
          id: 'count',
          href: ctaUrl(opts.siteUrl, opts.slug, 'countdown'),
          on: { click: () => ctx.track('cta_click', { placement: 'countdown' }) },
        },
        cd.text,
      )
    : h('div', { class: 'count', id: 'count' }, cd.text);
  const hero = h(
    'header',
    { class: 'hero' },
    canvas,
    h(
      'div',
      { class: 'txt' },
      h('div', null, h('h1', null, doc.meta.title), h('div', { class: 'sub' }, doc.meta.subtitle)),
      count,
    ),
  );

  // Plan
  const days = doc.days;
  let sel: string = store.get('day', '');
  if (!days.some((d) => d.date === sel)) sel = defaultDay(days, today);
  const vars: Record<string, string> = store.get('vars', {});
  let lastIdx: number | null = null;
  const strip = h('div', { class: 'strip', role: 'tablist', 'aria-label': t('aria.days'), id: 'strip' });
  const dayPanel = h('div', { class: 'panel', id: 'dayPanel' });

  const selectDay = (date: string) => {
    sel = date;
    store.set('day', sel);
    renderStrip();
    renderDay();
  };
  const renderStrip = () => {
    replace(
      strip,
      days.map((d) => {
        const [, , dd] = d.date.split('-');
        return h(
          'button',
          {
            class: 'day',
            role: 'tab',
            id: `d-${d.date}`,
            'aria-selected': String(d.date === sel),
            on: {
              click: () => {
                selectDay(d.date);
                window.scrollTo({ top: 0 });
              },
            },
          },
          h('span', null, weekdayShort(d.date)),
          h('b', null, String(Number(dd))),
          d.date === today ? h('em', { class: 'today' }, t('day.today')) : null,
        );
      }),
    );
    strip.querySelector('.day[aria-selected="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  };
  const renderDay = () => {
    const idx = days.findIndex((d) => d.date === sel);
    const day = days[idx]!;
    const key = day.variants.some((v) => v.key === vars[day.date]) ? vars[day.date]! : 'A';
    const v = day.variants.find((x) => x.key === key)!;
    const single = day.variants.length === 1;
    const elev = v.elevation === null ? undefined : (v.elevation ?? day.elevation);
    replace(
      dayPanel,
      h(
        'div',
        { class: 'dayhead' },
        h('span', { class: 'area' }, `${weekdayShort(day.date)} ${dayMonth(day.date)} · ${day.area}`),
        h('h2', null, day.title),
        h('p', null, rich(day.lead)),
      ),
      single
        ? null
        : h(
            'div',
            {
              class: 'seg',
              role: 'group',
              'aria-label': t('aria.variants'),
              style: { '--n': String(day.variants.length) },
            },
            day.variants.map((x) =>
              h(
                'button',
                {
                  id: `var-${x.key}`,
                  type: 'button',
                  'aria-pressed': String(x.key === key),
                  on: {
                    click: () => {
                      vars[day.date] = x.key;
                      store.set('vars', vars);
                      renderDay();
                    },
                  },
                },
                `${x.key} · ${x.name}`,
                h('small', null, x.sub),
              ),
            ),
          ),
      day.fixed
        ? h(
            'div',
            { class: 'card' },
            h('h3', null, day.fixed.title ?? t('day.fixed')),
            itemList(day.fixed.items, ctx),
          )
        : null,
      elev ? elevation(elev) : null,
      h(
        'div',
        { class: 'card' },
        h('h3', null, single ? v.name : t('day.variant_title', { key, name: v.name })),
        h('p', { class: 'note' }, rich(v.lead)),
        itemList(v.items, ctx),
      ),
      day.after
        ? h('div', { class: 'card' }, h('h3', null, day.after.title), itemList(day.after.items, ctx))
        : null,
      day.warn ? h('p', { class: 'warn' }, rich(day.warn)) : null,
    );
    dayPanel.style.setProperty('--dir', lastIdx !== null && idx < lastIdx ? '-14px' : '14px');
    replay(dayPanel, 'anim');
    lastIdx = idx;
  };

  // Swipe left/right on the day panel to change day
  let sx: number | null = null;
  let sy = 0;
  dayPanel.addEventListener(
    'touchstart',
    (e) => {
      sx = e.touches[0]!.clientX;
      sy = e.touches[0]!.clientY;
    },
    { passive: true },
  );
  dayPanel.addEventListener(
    'touchend',
    (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0]!.clientX - sx;
      const dy = e.changedTouches[0]!.clientY - sy;
      sx = null;
      if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
      const i = days.findIndex((d) => d.date === sel) + (dx < 0 ? 1 : -1);
      if (i >= 0 && i < days.length) selectDay(days[i]!.date);
    },
    { passive: true },
  );

  const planSection = h('section', { id: 'v-plan' }, strip, dayPanel);

  // Module tabs
  const byId = new Map(doc.modules.map((m) => [m.id, m]));
  const tabSection = (tab: Tab) => {
    const lead = tab.lead ? h('p', null, rich(tab.lead)) : null;
    const views = tab.modules.map((id) => renderModule(byId.get(id)!, ctx));
    const dynamicLead = views.find((v) => v.lead)?.lead;
    return h(
      'section',
      { id: `v-${tab.id}`, hidden: true },
      h(
        'div',
        { class: 'panel' },
        h(
          'div',
          { class: 'dayhead' },
          h('span', { class: 'area' }, tab.eyebrow),
          h('h2', null, tab.title),
          lead ?? dynamicLead ?? null,
        ),
        views.flatMap((v) => v.nodes),
      ),
    );
  };
  const sections = doc.tabs.map(tabSection);

  const footer = h(
    'footer',
    { class: 'foot' },
    h(
      'a',
      {
        class: 'cta',
        href: ctaUrl(opts.siteUrl, opts.slug, 'footer'),
        on: { click: () => ctx.track('cta_click', { placement: 'footer' }) },
      },
      t('brand.made_with'),
    ),
    h('span', null, t('brand.cta_sub')),
  );

  // Bottom tab bar
  const views = ['plan', ...doc.tabs.map((x) => x.id)];
  const ind = h('i', { class: 'ind', id: 'ind', 'aria-hidden': 'true' });
  const planIcon = doc.theme.scene === 'mountains' ? 'plan_mountains' : 'plan';
  const tabButtons = [
    h('button', { class: 'tab', role: 'tab', id: 't-plan', type: 'button' }, icon(planIcon), t('tab.plan')),
    ...doc.tabs.map((x) =>
      h('button', { class: 'tab', role: 'tab', id: `t-${x.id}`, type: 'button' }, icon(x.icon), x.label),
    ),
  ];
  const nav = h(
    'nav',
    {
      class: 'tabs',
      role: 'tablist',
      'aria-label': t('aria.tabs'),
      style: { '--tabs': String(views.length) },
    },
    ind,
    tabButtons,
  );
  const show = (view: string) => {
    const v = views.includes(view) ? view : 'plan';
    views.forEach((x, i) => {
      const sec = x === 'plan' ? planSection : sections[i - 1]!;
      sec.hidden = x !== v;
      tabButtons[i]!.setAttribute('aria-selected', String(x === v));
    });
    ind.style.transform = `translateX(${views.indexOf(v) * 100}%)`;
    const panel = (
      v === 'plan' ? null : sections[views.indexOf(v) - 1]!.querySelector('.panel')
    ) as HTMLElement | null;
    if (panel) replay(panel, 'anim');
    store.set('view', v);
    window.scrollTo({ top: 0 });
  };
  tabButtons.forEach((b, i) => {
    b.addEventListener('click', () => show(views[i]!));
  });

  replace(root, h('div', { class: 'wrap' }, hero, planSection, sections, footer), nav, toastEl);
  mountScene(canvas, doc.theme);
  renderStrip();
  renderDay();
  show(location.hash.slice(1) || store.get('view', 'plan'));
}
