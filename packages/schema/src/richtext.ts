import { z } from 'zod';
import { isSafeHref } from './richtext-parse.ts';

export * from './richtext-parse.ts';

/** Links in RichText that are not https are rejected instead of silently dropped. */
export const RichText = z
  .string()
  .min(1)
  .max(1200)
  .superRefine((s, ctx) => {
    const re = /\[([^\]\n]{1,200})\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;
    for (const m of s.matchAll(re)) {
      if (!isSafeHref(m[2]!)) {
        ctx.addIssue({
          code: 'custom',
          message: `Link "${m[2]}" must start with https:// (other links are not allowed)`,
        });
      }
    }
    if (/<[a-z/!]/i.test(s)) {
      ctx.addIssue({
        code: 'custom',
        message: 'HTML is not allowed. Use **bold** and [links](https://…)',
      });
    }
  })
  .meta({ examples: ['**Gondola from Olang** and 1–2 h on blue runs, [map](https://www.kronplatz.com/)'] });
