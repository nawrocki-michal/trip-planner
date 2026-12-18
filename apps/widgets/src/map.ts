import 'maplibre-gl/dist/maplibre-gl.css';
import { h } from '@trip-planner/dom';
import { MAP_STYLE_URL } from '@trip-planner/renderer';
import * as maplibregl from 'maplibre-gl';
import workerCode from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';

// The widget is a single HTML file: the (self-contained) worker runs from a blob URL.
maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' })));

export interface Pin {
  id: string;
  name: string;
  lat: number;
  lng: number;
  muted?: boolean;
}

/** MapLibre with OpenFreeMap tiles; pins coloured by state. Returns a container and an updater. */
export function pinMap(pins: Pin[]): { node: HTMLElement; update: (pins: Pin[]) => void } {
  const node = h('div', { class: 'map' });
  let markers: maplibregl.Marker[] = [];
  let map: maplibregl.Map | null = null;
  const accent = () =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#C93D6E';
  const draw = (list: Pin[]) => {
    if (!map) return;
    for (const m of markers) m.remove();
    markers = list.map((p) =>
      new maplibregl.Marker({ color: p.muted ? '#9AA7B3' : accent() })
        .setLngLat([p.lng, p.lat])
        .setPopup(new maplibregl.Popup({ offset: 14 }).setText(p.name))
        .addTo(map!),
    );
    if (list.length) {
      const b = new maplibregl.LngLatBounds();
      for (const p of list) b.extend([p.lng, p.lat]);
      map.fitBounds(b, { padding: 40, maxZoom: 15, animate: false });
    }
  };
  // Wait until the node is in the document and has a size.
  requestAnimationFrame(() => {
    try {
      map = new maplibregl.Map({
        container: node,
        style: MAP_STYLE_URL,
        attributionControl: { compact: true },
      });
      draw(pins);
    } catch {
      node.textContent = '';
    }
  });
  return { node, update: draw };
}
