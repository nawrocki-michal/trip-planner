import { h, replace } from '@trip-planner/dom';
import { type MessageKey, t } from '@trip-planner/i18n';
import { askModel, startWidget } from './shared.ts';

interface Line {
  field: string;
  label: string;
  value: string;
  status: 'confirmed' | 'inferred' | 'assumed' | 'unknown';
  required: boolean;
}
interface Payload {
  trip_id: string;
  stage: string;
  completeness: number;
  lines: Line[];
  tabs: string[];
  traps: { title: string; note?: string }[];
}

const widget = startWidget('brief_card', {
  onResult: (r) => {
    const p = r.structuredContent as Payload | undefined;
    if (!p?.lines) return;
    // Both buttons need Claude to act, so they go through the chat (the host may ask to send).
    const status = h('p', { class: 'hint', role: 'status' });
    replace(
      widget.root,
      h(
        'div',
        { class: 'wrap' },
        h(
          'div',
          { class: 'whead' },
          h('span', { class: 'area' }, t(`w.stage.${p.stage}` as MessageKey)),
          h(
            'div',
            { class: 'progress', 'aria-hidden': 'true' },
            h('i', { style: { width: `${p.completeness}%` } }),
          ),
          h('span', { class: 'hint' }, t('w.completeness', { n: p.completeness })),
        ),
        h(
          'div',
          { class: 'wcard' },
          h(
            'div',
            null,
            p.lines.map((l) =>
              h(
                'div',
                { class: 'bline' },
                h(
                  'span',
                  { class: 'k' },
                  h('span', { class: `status-dot ${l.status}`, title: t(`w.status.${l.status}`) }),
                  l.label,
                ),
                h(
                  'span',
                  null,
                  l.value,
                  l.status !== 'confirmed'
                    ? h('span', { class: 'hint' }, ` (${t(`w.status.${l.status}`)})`)
                    : null,
                ),
                h(
                  'button',
                  {
                    class: 'linkbtn',
                    type: 'button',
                    on: { click: () => void askModel(widget, t('w.msg.change', { field: l.label }), status) },
                  },
                  t('w.change'),
                ),
              ),
            ),
          ),
        ),
        p.traps.length
          ? h(
              'div',
              { class: 'wcard' },
              h('h3', null, t('w.traps')),
              h(
                'ul',
                { class: 'list' },
                p.traps.map((tr) => h('li', null, tr.title)),
              ),
            )
          : null,
        h('p', { class: 'hint' }, `${t('w.modules')}: ${p.tabs.join(', ')}`),
        p.stage === 'ready'
          ? h(
              'div',
              { class: 'actions' },
              h(
                'button',
                {
                  class: 'primary',
                  type: 'button',
                  on: {
                    click: () =>
                      void askModel(
                        widget,
                        `${t('w.msg.generate')} (Trip Planner, trip_id: ${p.trip_id})`,
                        status,
                      ),
                  },
                },
                t('w.generate'),
              ),
            )
          : null,
        status,
      ),
    );
  },
});
