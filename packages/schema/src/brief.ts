import { z } from 'zod';
import { ISODate } from './common.ts';

export const FieldStatus = z.enum(['unknown', 'assumed', 'inferred', 'confirmed']);
export type FieldStatus = z.infer<typeof FieldStatus>;

export const STAGES = ['draft', 'core_done', 'details', 'ready', 'generated'] as const;
export const Stage = z.enum(STAGES);
export type Stage = z.infer<typeof Stage>;

export const TRIP_TYPES = ['ski', 'city', 'beach', 'road', 'nature', 'food', 'event'] as const;
export const TripType = z.enum(TRIP_TYPES);

const Country = z
  .string()
  .regex(/^[A-Z]{2}$/, 'ISO 3166-1 alpha-2 country code, uppercase')
  .meta({ examples: ['IT'] });
const Lang = z
  .string()
  .regex(/^[a-z]{2}$/, 'ISO 639-1 language code')
  .meta({ examples: ['en'] });
const Who = z.string().trim().max(40).optional();
const perPerson = <T extends z.ZodType>(value: T) =>
  z
    .array(z.strictObject({ who: Who, value }))
    .min(1)
    .max(20);
const Hhmm = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'time in HH:MM format');
const Level = z.enum(['low', 'medium', 'high']);

/**
 * Every brief field and the shape of its value. Questions (data, packages/onboarding)
 * point at these ids; update_brief validates answers against these schemas.
 */
export const FIELD_SCHEMAS = {
  destination: z.strictObject({
    name: z.string().trim().min(1).max(80),
    /** Countries of the destination (most trips: one). */
    countries: z.array(Country).min(1).max(10).optional(),
    region: z.string().trim().max(80).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  }),
  dates: z
    .strictObject({
      start: ISODate.optional(),
      end: ISODate.optional(),
      /** "YYYY-MM" when only the month is known. */
      month: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
        .optional(),
      /** With `month`: "late March" → part "late"; the proposed days then start in that part. */
      part: z
        .enum(['early', 'mid', 'late'])
        .optional()
        .describe('With month only: which part of the month the user named ("late March" → "late").'),
      length_days: z.number().int().min(1).max(60).optional(),
      flexible: z.boolean().default(false),
    })
    .refine((d) => (d.start && d.end) || d.month, 'give start and end, or month')
    .refine((d) => !d.start || !d.end || d.start <= d.end, 'end must not be before start'),
  party: z.strictObject({
    adults: z.number().int().min(1).max(30),
    children: z
      .array(z.strictObject({ age: z.number().int().min(0).max(17) }))
      .max(15)
      .default([]),
    notes: z.string().trim().max(200).optional(),
  }),
  'party.special_needs': z.boolean(),
  'party.languages': z.array(Lang).min(1).max(8),
  'travel.origin': z.string().trim().min(1).max(80),
  'travel.mode': z.enum(['plane', 'car', 'train', 'bus', 'local']),
  'travel.transit_countries': z.array(Country).max(10),
  stays: z.strictObject({
    status: z.enum(['booked', 'searching', 'multiple']),
    bases: z
      .array(
        z.strictObject({
          name: z.string().trim().min(1).max(80),
          town: z.string().trim().max(80).optional(),
          from: ISODate.optional(),
          to: ISODate.optional(),
          lat: z.number().min(-90).max(90).optional(),
          lng: z.number().min(-180).max(180).optional(),
        }),
      )
      .max(20)
      .default([]),
  }),
  trip_types: z.array(TripType).min(1).max(7),

  'ski.equipment': perPerson(z.enum(['ski', 'snowboard'])),
  'ski.level': perPerson(z.enum(['blue', 'red', 'black', 'offpiste'])),
  'ski.pass': z.string().trim().min(1).max(80),
  'ski.gear': z.enum(['own', 'rent', 'mixed']),
  'ski.school': z.boolean(),
  'ski.rhythm': z.enum(['full_day', 'with_breaks']),
  'ski.favorites': z.array(z.enum(['snowpark', 'freeride', 'long_runs', 'groomed', 'views'])).max(5),

  'city.interests': z
    .array(z.enum(['museums', 'architecture', 'food', 'nightlife', 'shopping', 'viewpoints']))
    .min(1)
    .max(6),
  'city.transport': z.enum(['walk', 'public', 'car']),
  'city.advance_tickets': z.array(z.string().trim().max(80)).max(20),
  'city.hours': z.enum(['light', 'balanced', 'full']),

  'beach.split': z.strictObject({
    beach_days: z.number().int().min(0).max(60),
    trip_days: z.number().int().min(0).max(60),
  }),
  'beach.kind': z.array(z.enum(['sand', 'calm_water', 'kids', 'wild'])).max(4),
  'beach.water': z.array(z.enum(['snorkeling', 'diving', 'boat_trips', 'sup', 'kitesurf'])).max(5),

  'road.route': z.strictObject({
    shape: z.enum(['a_to_b', 'loop']),
    must_stops: z.array(z.string().trim().max(80)).max(20).default([]),
  }),
  'road.max_drive_hours': z.number().min(1).max(14),
  'road.car': z.enum(['own', 'rental']),
  'road.drivers': z.number().int().min(1).max(8),
  'road.stays': z.enum(['booked', 'on_the_go']),

  'nature.fitness': z.strictObject({
    km: z.number().min(1).max(60),
    ascent_m: z.number().int().min(0).max(4000),
  }),
  'nature.experience': z.enum(['marked', 'demanding', 'via_ferrata']),
  'nature.gear': z.enum(['own', 'rent', 'none']),
  'nature.huts': z.boolean(),

  'food.experiences': z
    .array(z.enum(['street_food', 'fine_dining', 'markets', 'cooking_class', 'wineries', 'local_classics']))
    .min(1)
    .max(6),
  'food.budget': Level,
  'food.reservations': z.boolean(),

  'event.details': z.strictObject({
    name: z.string().trim().min(1).max(80),
    date: ISODate.optional(),
    time: Hhmm.optional(),
    venue: z.string().trim().max(80).optional(),
  }),
  'event.tickets': z.boolean(),

  'kids.sleep': z.string().trim().max(120),
  'kids.carry': z.enum(['stroller', 'carrier', 'none']),
  'kids.max_drive_hours': z.number().min(0.5).max(8),
  'kids.attractions': z.array(z.enum(['playgrounds', 'zoo', 'aquapark', 'museums', 'nature'])).max(5),

  'constraints.diet': z
    .array(
      z.strictObject({
        who: Who,
        diet: z.enum([
          'celiac',
          'gluten_free',
          'vegetarian',
          'vegan',
          'lactose_free',
          'nut_allergy',
          'seafood_allergy',
          'halal',
          'kosher',
          'other',
        ]),
        note: z.string().trim().max(120).optional(),
      }),
    )
    .max(20),
  'constraints.mobility': z.string().trim().max(200),
  'constraints.pets': z.array(z.string().trim().max(60)).max(5),
  budget: z.strictObject({
    level: Level,
    amount: z.number().positive().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    per: z.enum(['trip', 'day', 'person']).optional(),
  }),

  'style.pace': z.enum(['calm', 'balanced', 'intense']),
  'style.day_start': Hhmm,
  'style.crowds': Level,
  'style.food_priority': Level,
  'style.variants': z.union([z.literal(1), z.literal(3)]),

  bookings: z
    .array(
      z.strictObject({
        kind: z.enum(['flight', 'train', 'stay', 'ticket', 'car', 'other']),
        summary: z.string().trim().min(1).max(200),
        date: ISODate.optional(),
        time: Hhmm.optional(),
      }),
    )
    .max(30),
  inspirations: z.boolean(),
  must_see: z.array(z.string().trim().min(1).max(80)).max(30),
  must_avoid: z.array(z.string().trim().min(1).max(80)).max(30),
} satisfies Record<string, z.ZodType>;

export type FieldId = keyof typeof FIELD_SCHEMAS;
export const FIELD_IDS = Object.keys(FIELD_SCHEMAS) as FieldId[];
export type FieldValue<F extends FieldId> = z.infer<(typeof FIELD_SCHEMAS)[F]>;

export const FieldSource = z.enum(['user', 'model', 'default', 'rule', 'inspiration', 'booking', 'server']);

export const BriefField = z.object({
  value: z.unknown(),
  status: FieldStatus,
  source: FieldSource.optional(),
  /** e.g. only the month is known: counts as filled, but returns as a question before `ready`. */
  needs_confirmation: z.boolean().optional(),
  updated_at: z.iso.datetime({ offset: true }),
});
export type BriefField = z.infer<typeof BriefField>;

export const Brief = z.object({
  id: z.string(),
  trip_id: z.string(),
  stage: Stage,
  locale: z.enum(['en']).default('en'),
  description: z.string().max(4000).default(''),
  fields: z.record(z.string(), BriefField),
  /**
   * What the planning ends in: the trip app (default) or only the plan as data (export_plan),
   * e.g. for an agent in Slack. Missing in older briefs = "app".
   */
  output: z.enum(['app', 'plan']).optional(),
  /** Question ids already put to the user, in order. */
  asked: z.array(z.string()).default([]),
  /** Brief accepted by the user ("Generate plan"); assumed/inferred fields count as accepted. */
  accepted_at: z.iso.datetime({ offset: true }).optional(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
});
export type Brief = z.infer<typeof Brief>;

export function fieldValue<F extends FieldId>(
  brief: Pick<Brief, 'fields'>,
  id: F,
): FieldValue<F> | undefined {
  const f = brief.fields[id];
  if (!f || f.status === 'unknown') return undefined;
  return f.value as FieldValue<F>;
}

export function fieldStatus(brief: Pick<Brief, 'fields'>, id: FieldId): FieldStatus {
  return brief.fields[id]?.status ?? 'unknown';
}
