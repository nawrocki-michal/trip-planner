/**
 * Used instead of maplibre-gl in the plan/app preview widgets: the embedded app shows its
 * "map needs internet" message on the map tab, and the widget stays ~1 MB smaller.
 * The places widgets bundle the real MapLibre.
 */
class NoMap {
  constructor() {
    throw new Error('map not available in preview');
  }
}

export { NoMap as Map };
