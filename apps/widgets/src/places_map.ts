import { h, replace } from '@trip-planner/dom';
import { t } from '@trip-planner/i18n';
import { navigateUrl } from '@trip-planner/renderer';
import { pinMap } from './map.ts';
import { startWidget } from './shared.ts';

interface Place {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address?: string;
}

const widget = startWidget('places_map', {
  onResult: (r) => {
    const places = (r.structuredContent?.places ?? []) as Place[];
    if (!places.length) {
      replace(widget.root, h('p', { class: 'note' }, t('w.places.empty')));
      return;
    }
    replace(
      widget.root,
      h(
        'div',
        { class: 'wrap' },
        pinMap(places).node,
        h(
          'div',
          { class: 'wcard' },
          places.map((p) =>
            h(
              'div',
              { class: 'place' },
              h('div', { class: 'ph', 'aria-hidden': 'true' }, p.name.slice(0, 1)),
              h(
                'div',
                null,
                h('strong', null, p.name),
                p.address ? h('div', { class: 'meta' }, p.address) : null,
              ),
              h(
                'button',
                {
                  class: 'btn',
                  type: 'button',
                  on: { click: () => void widget.app.openLink({ url: navigateUrl(p) }) },
                },
                t('places.navigate'),
              ),
            ),
          ),
        ),
      ),
    );
  },
});
