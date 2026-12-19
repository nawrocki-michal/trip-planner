import { z } from 'zod';
import { FieldSource, TRIP_TYPES } from './brief.ts';
import { ISODate } from './common.ts';
import { PRICE_UNITS } from './modules.ts';
import { PLACE_CATEGORIES } from './trip.ts';

/**
 * The trip as data for another agent (export_plan): a projection of the brief and the trip
 * document without the presentation layer (no theme, tabs or tab texts). RichText becomes
 * plain text. `plan_version` changes only on a backward-incompatible change.
 */

export const PLAN_VERSION = 1;

const Str = z.string();
const NStr = z.string().nullable();
const Refs = z.array(z.string()).describe('Ids of entries in `sources`.');

export const Money = z
  .object({
    /** The price as shown to a person, e.g. "from 900 PLN/night". */
    display: Str,
    /** Only when the planner gave a number; never parsed from `display`. */
    amount: z.number().nullable(),
    /** ISO 4217. */
    currency: NStr,
    unit: z.enum(PRICE_UNITS).nullable(),
  })
  .describe('A price: `display` for people, `amount` + `currency` for agents (null when not given).');
export type Money = z.infer<typeof Money>;

const PlanItem = z.object({
  time: NStr,
  text: Str,
  place_id: NStr,
  source_ids: Refs,
});

const Offer = z.object({
  /** Stable within this export: "stay-1", "flight-2", "activity-1". */
  id: Str,
  name: Str,
  area: NStr,
  url: NStr,
  price: Money.nullable(),
  note: NStr,
  source_ids: Refs,
});

export const NEXT_ACTION_KINDS = ['confirm', 'book', 'arrange', 'check_price'] as const;

export const TripPlan = z.object({
  plan_version: z.literal(PLAN_VERSION),
  trip_id: Str,
  status: z.enum(['draft', 'previewed', 'published']),
  /** Published version of the app; null before the first publish. */
  version: z.number().int().nullable(),
  /** Link to the trip app once published. */
  url: NStr,
  /** Private preview of the trip app (not published, not the link to share); null if none yet. */
  preview_url: NStr,
  generated_at: z.iso.datetime({ offset: true }),

  trip: z.object({
    title: Str,
    destination: z.object({ name: Str, countries: z.array(Str) }),
    dates: z.object({ start: ISODate, end: ISODate }),
    /** IANA zone of the destination. */
    timezone: NStr,
    origin: NStr,
    travel_mode: z.enum(['plane', 'car', 'train', 'bus', 'local']).nullable(),
    trip_types: z.array(z.enum(TRIP_TYPES)),
    party: z.object({
      adults: z.number().int().nullable(),
      children_ages: z.array(z.number().int()),
      label: NStr,
    }),
    diets: z.array(z.object({ who: NStr, diet: Str, note: NStr })),
    /** The user's budget from the brief. */
    budget: z
      .object({
        level: z.enum(['low', 'medium', 'high']),
        amount: z.number().nullable(),
        currency: NStr,
        per: z.enum(['trip', 'day', 'person']).nullable(),
      })
      .nullable(),
  }),

  days: z.array(
    z.object({
      date: ISODate,
      kind: z.enum(['travel', 'base', 'move']),
      area: Str,
      title: Str,
      summary: Str,
      warning: NStr,
      /** Shared by every variant (a flight, a timed ticket). */
      fixed: z.array(PlanItem),
      /** Options left for the morning; the traveller picks one. */
      variants: z.array(
        z.object({
          key: z.enum(['A', 'B', 'C']),
          name: Str,
          subtitle: Str,
          summary: Str,
          items: z.array(PlanItem),
        }),
      ),
      /** After the chosen variant, the same for all (e.g. the way back). */
      after: z.array(PlanItem),
    }),
  ),

  logistics: z.object({
    /** Planner's estimate of the total, from the offers module. */
    budget_estimate: Money.nullable(),
    stays: z.array(Offer),
    flights: z.array(Offer),
    activities: z.array(Offer),
    tickets: z.array(
      z.object({
        id: Str,
        title: Str,
        status: z.enum(['to_book', 'booked']),
        date: ISODate.nullable(),
        time: NStr,
        book_by: ISODate.nullable(),
        url: NStr,
        price: Money.nullable(),
        note: NStr,
        source_ids: Refs,
      }),
    ),
  }),

  checklist: z.array(
    z.object({
      id: Str,
      title: Str,
      note: NStr,
      /** Set when the item comes from a curated destination rule (vignette, insurance…). */
      rule_id: NStr,
      source_ids: Refs,
    }),
  ),
  places: z.array(
    z.object({
      id: Str,
      name: Str,
      lat: z.number(),
      lng: z.number(),
      category: z.enum(PLACE_CATEGORIES),
      address: NStr,
    }),
  ),
  sources: z.array(z.object({ id: Str, title: Str, url: Str, accessed: ISODate.nullable() })),

  /** What the planner assumed or deduced instead of hearing it from the user: confirm before acting. */
  assumptions: z.array(
    z.object({
      field: Str,
      value: z.unknown(),
      status: z.enum(['assumed', 'inferred']),
      source: FieldSource.nullable(),
    }),
  ),
  /**
   * What is left to do, built by the server. `requires_approval` = it costs money or needs
   * personal data: never act on it without the user's explicit yes.
   */
  next_actions: z.array(
    z.object({
      id: Str,
      kind: z.enum(NEXT_ACTION_KINDS),
      title: Str,
      due_by: ISODate.nullable(),
      requires_approval: z.boolean(),
      /** Ids in this plan: ticket, offer, checklist item or assumption field. */
      refs: z.array(Str),
    }),
  ),
});
export type TripPlan = z.infer<typeof TripPlan>;
export type NextAction = TripPlan['next_actions'][number];

/** The public contract: JSON Schema of TripPlan (docs/plan.schema.json). */
export function tripPlanJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(TripPlan, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;
}
