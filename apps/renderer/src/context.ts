import type { Child } from '@trip-planner/dom';
import type { TripDocument } from '@trip-planner/schema';
import type { Store } from './store.ts';

export interface RenderContext {
  doc: TripDocument;
  slug: string;
  store: Store;
  todayISO: string;
  reduceMotion: boolean;
  toast: (msg: string) => void;
  burst: () => void;
  /** Analytics hook; no-op in tests and previews. */
  track: (event: string, data?: Record<string, string>) => void;
}

/** A module renders cards; it may also provide the tab header lead (checklist progress). */
export interface ModuleView {
  nodes: Child[];
  lead?: Node;
}
