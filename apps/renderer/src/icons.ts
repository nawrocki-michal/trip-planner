import { s } from '@trip-planner/dom';
import type { TabIcon } from '@trip-planner/schema';

/** Static icon paths (24×24, stroke). Never built from trip data. */
const PATHS: Record<TabIcon | 'plan_mountains' | 'plan', string[]> = {
  plan_mountains: ['M3 20l6-12 4 7 3-4 5 9z'],
  plan: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4M16 3v4'],
  list: ['M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2'],
  utensils: ['M7 3v8a2 2 0 0 0 2 2v8M11 3v8M7 7h4M17 3c-2 2-2 6 0 8v10'],
  info: ['M12 11v6M12 7.5v.5'],
  ticket: ['M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z', 'M14 7v10'],
  route: [
    'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    'M8 17h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7',
  ],
  map: ['M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z', 'M9 4v14M15 6v14'],
  chat: ['M4 5h16v11H9l-5 4z', 'M8 10h8'],
  star: ['M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z'],
};

export function icon(name: keyof typeof PATHS): SVGElement {
  const svg = s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  if (name === 'info') svg.appendChild(s('circle', { cx: '12', cy: '12', r: '9' }));
  for (const d of PATHS[name]) svg.appendChild(s('path', { d }));
  return svg;
}
