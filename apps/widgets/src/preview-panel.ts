import { h, replace } from '@trip-planner/dom';
import { t } from '@trip-planner/i18n';
import type { TripDocument } from '@trip-planner/schema';
import { embedApp } from './preview.ts';
import { resultText, type ToolResult, tellModel, type Widget } from './shared.ts';

export interface Published {
  url: string;
  share_text: string;
  version?: number;
}

/** After publishing: the link, a message to copy for the group, and a button to open the app. */
export function publishedCard(widget: Widget, p: Published): HTMLElement {
  const status = h('p', { class: 'hint', role: 'status' });
  const share = h('textarea', { rows: '3', readonly: true }, p.share_text) as HTMLTextAreaElement;
  const copy = h(
    'button',
    {
      class: 'primary',
      type: 'button',
      on: {
        click: async () => {
          share.select();
          try {
            await navigator.clipboard.writeText(p.share_text);
          } catch {
            // sandboxed frames may block the clipboard; the text is selected for Cmd/Ctrl+C
          }
          status.textContent = t('w.copied');
        },
      },
    },
    t('w.copy'),
  );
  return h(
    'div',
    { class: 'wcard' },
    h('h3', null, t('w.published')),
    h('p', null, p.url),
    share,
    h(
      'div',
      { class: 'actions' },
      copy,
      h(
        'button',
        { class: 'btn', type: 'button', on: { click: () => void widget.app.openLink({ url: p.url }) } },
        t('w.open_app'),
      ),
      status,
    ),
  );
}

/**
 * The trip app preview with “Publish”: publishing needs no writing from Claude, so the
 * widget calls publish_app itself and tells Claude afterwards.
 */
export function previewPanel(
  widget: Widget,
  opts: {
    tripId: string;
    doc: TripDocument;
    previewUrl: string | null;
    quality: { errors: string[]; warnings: string[] } | null;
    published: Published | null;
    onPublished?: (p: Published) => void;
  },
): HTMLElement {
  const top = h('div');
  const status = h('p', { class: 'hint', role: 'status' });
  const publish = h('button', { class: 'primary', type: 'button' }, t('w.publish')) as HTMLButtonElement;
  publish.addEventListener('click', async () => {
    publish.disabled = true;
    status.textContent = t('w.publishing');
    let res: ToolResult;
    try {
      res = await widget.call('publish_app', { trip_id: opts.tripId });
    } catch {
      status.textContent = t('w.error');
      publish.disabled = false;
      return;
    }
    const out = res.structuredContent as unknown as Published | undefined;
    if (res.isError || !out?.url) {
      status.textContent = resultText(res).split('\n').slice(0, 3).join(' ');
      publish.disabled = false;
      return;
    }
    replace(top, publishedCard(widget, out));
    opts.onPublished?.(out);
    await tellModel(
      widget,
      `Trip Planner: the user published the app from the form. Link: ${out.url}. Message for the crew: ${out.share_text}. Do not publish again; for changes: update_day/save_module, then preview_app and publish_app.`,
    );
  });
  // Quality notes are written for Claude (it fixes them); the user only sees that work goes on.
  const errors = opts.quality?.errors ?? [];
  if (opts.published) replace(top, publishedCard(widget, opts.published));
  else
    replace(
      top,
      h(
        'div',
        { class: 'actions' },
        errors.length ? null : publish,
        opts.previewUrl
          ? h(
              'button',
              {
                class: 'btn',
                type: 'button',
                on: { click: () => void widget.app.openLink({ url: opts.previewUrl! }) },
              },
              t('w.open'),
            )
          : null,
        status,
      ),
    );
  return h(
    'div',
    { class: 'wrap' },
    top,
    errors.length ? h('p', { class: 'note' }, t('w.still_fixing')) : null,
    embedApp(opts.doc, 'app'),
  );
}
