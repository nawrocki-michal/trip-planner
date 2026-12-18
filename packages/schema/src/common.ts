import { z } from 'zod';
import { RichText } from './richtext.ts';

export const Id = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,47}$/, 'lowercase letters, digits, "-" or "_", max 48 characters')
  .meta({ examples: ['ski-pass'] });

export const ISODate = z.iso.date().meta({ examples: ['2027-02-14'] });

export const HttpsUrl = z
  .url({ protocol: /^https$/, hostname: z.regexes.domain })
  .max(2000)
  .meta({ examples: ['https://www.kronplatz.com/en'] });

/** Short label rendered in a tight layout; we cap lengths so the model cannot break the design. */
export const ShortText = (max: number, example: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .meta({ examples: [example] });

export const ChipKind = z.enum(['blue', 'red', 'black', 'info', 'ok']);
export const Chip = z.object({
  label: ShortText(28, 'Blue'),
  kind: ChipKind,
});

export const SourceRefs = z.array(Id).max(8).optional();

export const Item = z.object({
  /** Free-form, e.g. "8:30", "morning", "10–12", "<10:00". Empty or missing = no time column text. */
  time: z
    .string()
    .trim()
    .max(8)
    .optional()
    .meta({ examples: ['8:30'] }),
  text: RichText,
  place_id: Id.optional(),
  chips: z.array(Chip).max(4).optional(),
  source_ids: SourceRefs,
});

export const Elevation = z.object({
  drop_m: z
    .number()
    .int()
    .min(10)
    .max(5000)
    .meta({ examples: [1302] }),
  title: ShortText(48, 'Kronplatz'),
  from: ShortText(32, 'summit 2275 m'),
  to: ShortText(32, 'valley 973 m'),
  /** Renders "up to 1302 m" instead of "1302 m" when the figure is a maximum. */
  up_to: z.boolean().optional(),
  direction: z.enum(['down', 'up']).default('down'),
});

export const Source = z.object({
  id: Id,
  title: ShortText(120, 'Kronplatz – lifts and opening hours'),
  url: HttpsUrl,
  accessed: ISODate.optional(),
});

export type Item = z.infer<typeof Item>;
export type Chip = z.infer<typeof Chip>;
export type Elevation = z.infer<typeof Elevation>;
export type Source = z.infer<typeof Source>;
