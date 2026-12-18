import { rm } from 'node:fs/promises';
import { build } from 'vite';

export const WIDGETS = ['questions', 'brief_card', 'places_review', 'places_map'];

await rm(new URL('./dist', import.meta.url), { recursive: true, force: true });
for (const name of WIDGETS) {
  process.env.WIDGET = name;
  await build({ configFile: new URL('./vite.config.ts', import.meta.url).pathname, logLevel: 'warn' });
  console.log(`built ${name}.html`);
}
