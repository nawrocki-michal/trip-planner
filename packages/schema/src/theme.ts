import { z } from 'zod';

export const SCENES = ['mountains', 'sea', 'city', 'desert', 'tropics', 'countryside'] as const;
/** Scenes that have a renderer implementation; others fall back to the closest one. */
export const IMPLEMENTED_SCENES = ['mountains', 'sea', 'city'] as const;

export const PALETTES = ['rose', 'ocean', 'forest', 'sunset', 'slate'] as const;

export const Scene = z.enum(SCENES);
export const Palette = z.enum(PALETTES);

export const Theme = z.object({
  scene: Scene,
  /** Named presets only: the model picks a look, it never writes colours. */
  palette: Palette.default('rose'),
  params: z
    .object({
      /** Label next to the summit / landmark, e.g. "2275 m". */
      peak_label: z.string().trim().max(14).optional(),
      /** mountains: draw a gondola from valley to summit. */
      gondola: z.boolean().optional(),
      /** mountains: falling snow. */
      snow: z.boolean().optional(),
      /** city: skyline flavour. */
      skyline: z.enum(['old_town', 'modern', 'hills']).optional(),
      /** sea: sun or moon is animated; boats on the water. */
      boats: z.boolean().optional(),
    })
    .default({}),
});

export type Theme = z.infer<typeof Theme>;
export type SceneId = z.infer<typeof Scene>;
export type PaletteId = z.infer<typeof Palette>;
