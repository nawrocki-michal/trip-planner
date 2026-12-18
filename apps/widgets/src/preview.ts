import { h } from '@trip-planner/dom';
import { renderApp } from '@trip-planner/renderer';
import type { TripDocument } from '@trip-planner/schema';

/**
 * Renders the real trip app (same code as the published one) inside the widget.
 * The document comes from the server, already assembled and validated.
 */
export function embedApp(doc: TripDocument, slug: string): HTMLElement {
  const host = h('div', { class: 'embed' });
  renderApp(host, doc, { slug: `preview-${slug}`, siteUrl: 'https://trip-planner.example' });
  return host;
}
