import type { z } from 'zod';
import { type Brief, type FieldId, fieldValue } from './brief.ts';
import { countryLanguages } from './countries.ts';
import {
  ChecklistModule,
  FoodModule,
  InfoCardsModule,
  type ModuleType,
  OffersModule,
  PhrasesModule,
  PlacesModule,
  RouteModule,
  SourcesModule,
  TicketsModule,
} from './modules.ts';
import type { TAB_ICONS } from './trip.ts';

export type TabIcon = (typeof TAB_ICONS)[number];

/** The default tab a module lands in when the server assembles tabs. */
export interface TabSlot {
  id: string;
  icon: TabIcon;
  /** i18n keys (packages/i18n) for the label, eyebrow and title. */
  label: string;
  eyebrow: string;
  title: string;
  /** Lower = earlier in the bottom bar. */
  order: number;
}

export interface ModuleDefinition<T extends ModuleType = ModuleType> {
  id: T;
  /** Whether the brief turns this module on (onboarding §13). */
  activeWhen: (brief: Pick<Brief, 'fields'>) => boolean;
  /** Brief fields this module needs; they become required questions while the module is active. */
  requires: FieldId[];
  contentSchema: z.ZodType;
  tab: TabSlot;
  /** Lower = higher inside its tab. */
  order: number;
  /** Short instruction for the host model, returned by get_planning_context. */
  guidance: string;
}

export function defineModule<T extends ModuleType>(def: ModuleDefinition<T>): ModuleDefinition<T> {
  return def;
}

const TABS = {
  list: {
    id: 'lista',
    icon: 'list',
    label: 'tab.list',
    eyebrow: 'tab.list.eyebrow',
    title: 'tab.list.title',
    order: 1,
  },
  food: {
    id: 'jedzenie',
    icon: 'utensils',
    label: 'tab.food',
    eyebrow: 'tab.food.eyebrow',
    title: 'tab.food.title',
    order: 2,
  },
  phrases: {
    id: 'zwroty',
    icon: 'chat',
    label: 'tab.phrases',
    eyebrow: 'tab.phrases.eyebrow',
    title: 'tab.phrases.title',
    order: 3,
  },
  tickets: {
    id: 'bilety',
    icon: 'ticket',
    label: 'tab.tickets',
    eyebrow: 'tab.tickets.eyebrow',
    title: 'tab.tickets.title',
    order: 4,
  },
  offers: {
    id: 'propozycje',
    icon: 'star',
    label: 'tab.offers',
    eyebrow: 'tab.offers.eyebrow',
    title: 'tab.offers.title',
    order: 1.5,
  },
  places: {
    id: 'mapa',
    icon: 'map',
    label: 'tab.places',
    eyebrow: 'tab.places.eyebrow',
    title: 'tab.places.title',
    order: 0,
  },
  info: {
    id: 'info',
    icon: 'info',
    label: 'tab.info',
    eyebrow: 'tab.info.eyebrow',
    title: 'tab.info.title',
    order: 9,
  },
} satisfies Record<string, TabSlot>;

const tripTypes = (b: Pick<Brief, 'fields'>) => fieldValue(b, 'trip_types') ?? [];
const diets = (b: Pick<Brief, 'fields'>) => fieldValue(b, 'constraints.diet') ?? [];

export const MODULES = {
  checklist: defineModule({
    id: 'checklist',
    activeWhen: () => true,
    requires: [],
    contentSchema: ChecklistModule,
    tab: TABS.list,
    order: 0,
    guidance:
      'Things to sort out before the trip. Start with the items from the trap rules (traps) – copy them unchanged, with rule_id. Add gear and bookings from the brief.',
  }),
  food: defineModule({
    id: 'food',
    activeWhen: (b) =>
      diets(b).length > 0 || tripTypes(b).includes('food') || fieldValue(b, 'style.food_priority') === 'high',
    requires: ['constraints.diet', 'budget', 'destination'],
    contentSchema: FoodModule,
    tab: TABS.food,
    order: 0,
    guidance:
      'Where to eat (specific places with a link), what to order (safe) and what to avoid (avoid) with the diet. Every place has a source.',
  }),
  phrases: defineModule({
    id: 'phrases',
    activeWhen: (b) => {
      if (diets(b).length > 0) return true;
      const spoken = fieldValue(b, 'party.languages') ?? ['en'];
      const local = countryLanguages(fieldValue(b, 'destination')?.countries);
      return local.length > 0 && !local.some((l) => spoken.includes(l));
    },
    requires: ['constraints.diet', 'party.languages', 'destination'],
    contentSchema: PhrasesModule,
    tab: TABS.phrases,
    order: 1,
    guidance:
      'Short phrases in the local language with an English translation; with a diet, diet phrases first. 4–10 items.',
  }),
  info_cards: defineModule({
    id: 'info_cards',
    activeWhen: () => true,
    requires: ['trip_types', 'destination'],
    contentSchema: InfoCardsModule,
    tab: TABS.info,
    order: 0,
    guidance:
      'Cards with local rules and numbers (hours, prices, crowds, regulations). Every card with facts has source_ids.',
  }),
  route: defineModule({
    id: 'route',
    activeWhen: (b) => fieldValue(b, 'travel.mode') === 'car' || tripTypes(b).includes('road'),
    requires: ['travel.origin', 'travel.mode', 'road.drivers'],
    contentSchema: RouteModule,
    tab: TABS.info,
    order: 1,
    guidance:
      'The drive there (waypoints), distance and time in summary, tolls and traffic notes in notes. Road trip: one leg per stretch.',
  }),
  tickets: defineModule({
    id: 'tickets',
    activeWhen: (b) => {
      const t = tripTypes(b);
      return (
        t.includes('city') || t.includes('event') || (fieldValue(b, 'city.advance_tickets') ?? []).length > 0
      );
    },
    requires: ['bookings'],
    contentSchema: TicketsModule,
    tab: TABS.tickets,
    order: 0,
    guidance:
      'Tickets and bookings: status (to_book / booked), visit date, booking deadline (book_by), link.',
  }),
  offers: defineModule({
    id: 'offers',
    // Nothing booked to sleep in, or a budget to fit flights into.
    activeWhen: (b) =>
      fieldValue(b, 'stays')?.status === 'searching' ||
      (fieldValue(b, 'budget')?.amount !== undefined && fieldValue(b, 'travel.mode') === 'plane'),
    requires: ['stays', 'budget', 'travel.origin', 'travel.mode'],
    contentSchema: OffersModule,
    tab: TABS.offers,
    order: 0,
    guidance:
      'Suggestions within the per-person budget (brief.budget): stay section – 3–5 places to stay when nothing is booked (different prices and areas); flight – 2–4 ways to get there from travel.origin (connections, typical prices, link to a search engine) when flying; activity – 3–6 paid attractions with a price. Every price is approximate and has a source. In budget: an estimate per person including stay and travel.',
  }),
  places: defineModule({
    id: 'places',
    activeWhen: (b) => fieldValue(b, 'inspirations') === true || (fieldValue(b, 'must_see') ?? []).length > 0,
    requires: ['must_see'],
    contentSchema: PlacesModule,
    tab: TABS.places,
    order: 0,
    guidance:
      'Map of the confirmed places of the trip. Content comes from places[]; the module has no fields of its own.',
  }),
  sources: defineModule({
    id: 'sources',
    activeWhen: () => true,
    requires: [],
    contentSchema: SourcesModule,
    tab: TABS.info,
    order: 9,
    guidance: 'List of sources rendered from sources[]. Always last in the Info tab.',
  }),
} satisfies { [K in ModuleType]: ModuleDefinition<K> };

export function activeModules(brief: Pick<Brief, 'fields'>): ModuleType[] {
  return (Object.values(MODULES) as ModuleDefinition[]).filter((m) => m.activeWhen(brief)).map((m) => m.id);
}

/**
 * Default tab layout for a set of module instances. Phrases join the food tab when both exist
 * (the PoC layout); otherwise each module goes to its slot.
 */
export function defaultTabLayout(
  modules: { id: string; type: ModuleType }[],
): { slot: TabSlot; moduleIds: string[] }[] {
  const hasFood = modules.some((m) => m.type === 'food');
  const bySlot = new Map<string, { slot: TabSlot; mods: { id: string; order: number }[] }>();
  for (const m of modules) {
    const def = MODULES[m.type] as ModuleDefinition;
    const slot = m.type === 'phrases' && hasFood ? TABS.food : def.tab;
    const entry = bySlot.get(slot.id) ?? { slot, mods: [] };
    entry.mods.push({ id: m.id, order: def.order });
    bySlot.set(slot.id, entry);
  }
  return [...bySlot.values()]
    .sort((a, b) => a.slot.order - b.slot.order)
    .map((e) => ({ slot: e.slot, moduleIds: e.mods.sort((a, b) => a.order - b.order).map((x) => x.id) }));
}
