import { z } from 'zod';
import { HttpsUrl, Id, ISODate, ShortText, SourceRefs } from './common.ts';
import { RichText } from './richtext.ts';

/** Module content schemas. `id` is the instance id (unique in a trip), `type` picks the module. */

const base = { id: Id, title: ShortText(40, 'Phrases').optional() };

export const PRICE_UNITS = ['person', 'night', 'trip', 'item'] as const;

/**
 * Numbers next to a price text, for agents that act on the plan (export_plan). Optional:
 * the text is for people, these are for computing a budget. `amount` needs `currency`.
 */
const PriceAmount = {
  amount: z
    .number()
    .min(0)
    .max(10_000_000)
    .optional()
    .describe('The price as a number, e.g. 900 for "from 900 PLN/night". Fill it together with the text.')
    .meta({ examples: [900] }),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, 'ISO 4217 currency code, uppercase')
    .optional()
    .meta({ examples: ['PLN'] }),
  unit: z
    .enum(PRICE_UNITS)
    .optional()
    .describe('What the amount is for: per person, per night, for the whole trip or per item.'),
};

export const ChecklistModule = z.object({
  ...base,
  type: z.literal('checklist'),
  items: z
    .array(
      z.object({
        id: Id,
        title: ShortText(80, 'Austrian digital vignette'),
        note: z.string().trim().max(240).optional(),
        /** Set when the item comes from a curated trap rule (server-side). */
        rule_id: Id.optional(),
        source_ids: SourceRefs,
      }),
    )
    .min(1)
    .max(40),
});

export const PhrasesModule = z.object({
  ...base,
  type: z.literal('phrases'),
  items: z
    .array(
      z.object({
        text: ShortText(140, 'Senza glutine, per favore.'),
        translation: ShortText(140, 'Gluten-free, please'),
        /** BCP 47 language tag of `text`, e.g. "it", "de". */
        lang: z
          .string()
          .regex(/^[a-z]{2,3}(-[A-Z]{2})?$/)
          .meta({ examples: ['it'] }),
      }),
    )
    .min(1)
    .max(24),
});

export const FoodModule = z.object({
  ...base,
  type: z.literal('food'),
  venues: z
    .object({
      title: ShortText(40, 'Where to eat').optional(),
      items: z
        .array(
          z.object({
            name: ShortText(60, 'Grazianihütte'),
            url: HttpsUrl.optional(),
            /** Left column, e.g. "2080 m" or "12:00". */
            meta: z.string().trim().max(8).optional(),
            note: RichText.optional(),
            place_id: Id.optional(),
            source_ids: SourceRefs,
          }),
        )
        .min(1)
        .max(20),
    })
    .optional(),
  safe: RichText.optional(),
  avoid: RichText.optional(),
  source_ids: SourceRefs,
});

export const InfoCard = z.object({
  title: ShortText(48, 'Ski pass and insurance').optional(),
  stats: z
    .array(z.object({ value: ShortText(10, '8:30'), label: ShortText(32, 'lifts open') }))
    .min(2)
    .max(6)
    .optional(),
  body: z.array(RichText).max(6).optional(),
  bullets: z.array(RichText).max(12).optional(),
  warn: RichText.optional(),
  source_ids: SourceRefs,
});

export const InfoCardsModule = z.object({
  ...base,
  type: z.literal('info_cards'),
  cards: z.array(InfoCard).min(1).max(12),
});

export const RouteModule = z.object({
  ...base,
  type: z.literal('route'),
  legs: z
    .array(
      z.object({
        title: ShortText(48, 'Day 1: Lisbon → Porto').optional(),
        waypoints: z.array(ShortText(40, 'Innsbruck')).min(2).max(20),
        /** Appended after the waypoints, e.g. "Ok. 1050–1100 km, 12–13 h." */
        summary: RichText.optional(),
        notes: z.array(RichText).max(10).optional(),
        source_ids: SourceRefs,
      }),
    )
    .min(1)
    .max(30),
});

export const TicketsModule = z.object({
  ...base,
  type: z.literal('tickets'),
  items: z
    .array(
      z.object({
        id: Id,
        title: ShortText(80, 'Oceanarium'),
        status: z.enum(['to_book', 'booked']),
        /** Day of the visit. */
        date: ISODate.optional(),
        time: z.string().trim().max(8).optional(),
        /** Last sensible day to book. */
        book_by: ISODate.optional(),
        url: HttpsUrl.optional(),
        price: z.string().trim().max(24).optional(),
        ...PriceAmount,
        note: RichText.optional(),
        source_ids: SourceRefs,
      }),
    )
    .min(1)
    .max(30),
});

/**
 * Proposals within the budget: where to stay (when nothing is booked), how to get there and
 * paid activities. Prices are estimates with sources; the user books themselves.
 */
export const OffersModule = z.object({
  ...base,
  type: z.literal('offers'),
  budget: z
    .object({
      /** Estimated total per person, e.g. "≈ 9,500 PLN". */
      estimate: ShortText(24, '≈ 9,500 PLN'),
      ...PriceAmount,
      /** The user's budget per person, e.g. "10,000 PLN". */
      limit: ShortText(24, '10,000 PLN').optional(),
      note: RichText.optional(),
    })
    .optional(),
  sections: z
    .array(
      z.object({
        kind: z.enum(['stay', 'flight', 'activity']),
        title: ShortText(40, 'Where to stay').optional(),
        items: z
          .array(
            z.object({
              name: ShortText(60, 'Fihalhohi Island Resort'),
              /** Price as shown, e.g. "from 900 PLN/night" or "≈ 3,200 PLN/person". */
              price: ShortText(24, 'from 900 PLN/night').optional(),
              ...PriceAmount,
              area: ShortText(40, 'atol South Malé').optional(),
              url: HttpsUrl.optional(),
              note: RichText.optional(),
              source_ids: SourceRefs,
            }),
          )
          .min(1)
          .max(8),
      }),
    )
    .min(1)
    .max(3),
  source_ids: SourceRefs,
});

export const SourcesModule = z.object({
  ...base,
  type: z.literal('sources'),
});

export const PlacesModule = z.object({
  ...base,
  type: z.literal('places'),
});

export const Module = z.discriminatedUnion('type', [
  ChecklistModule,
  PhrasesModule,
  FoodModule,
  InfoCardsModule,
  RouteModule,
  TicketsModule,
  OffersModule,
  SourcesModule,
  PlacesModule,
]);

export const MODULE_TYPES = [
  'checklist',
  'phrases',
  'food',
  'info_cards',
  'route',
  'tickets',
  'offers',
  'sources',
  'places',
] as const;
export type ModuleType = (typeof MODULE_TYPES)[number];

export type Module = z.infer<typeof Module>;
export type ModuleOf<T extends ModuleType> = Extract<Module, { type: T }>;
export type InfoCard = z.infer<typeof InfoCard>;
