import { h, replace } from '@trip-planner/dom';
import { t } from '@trip-planner/i18n';
import { pinMap } from './map.ts';
import { startWidget, tellModel } from './shared.ts';

interface Proposed {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address?: string;
  category: string;
  confidence: number;
}

const widget = startWidget('places_review', {
  onResult: (r) => {
    const sc = r.structuredContent as { trip_id?: string; places?: Proposed[] } | undefined;
    if (!sc?.trip_id) return;
    const places = sc.places ?? [];
    if (!places.length) {
      replace(widget.root, h('p', { class: 'note' }, t('w.places.empty')));
      return;
    }
    // Likely matches are pre-selected; the user unticks the wrong ones.
    const picked = new Map(places.map((p) => [p.id, p.confidence >= 0.6]));
    const map = pinMap(places.map((p) => ({ ...p, muted: !picked.get(p.id) })));
    const status = h('p', { class: 'hint', role: 'status' });
    const save = h(
      'button',
      { class: 'primary', type: 'button' },
      t('w.places.confirm'),
    ) as HTMLButtonElement;
    save.addEventListener('click', async () => {
      save.disabled = true;
      const ok = places.filter((p) => picked.get(p.id)).map((p) => p.id);
      const no = places.filter((p) => !picked.get(p.id)).map((p) => p.id);
      try {
        await widget.call('confirm_places', { trip_id: sc.trip_id, place_ids: ok, rejected: no });
        await tellModel(widget, t('w.places.msg', { ok: ok.length, no: no.length }));
        status.textContent = t('w.saved');
      } catch {
        status.textContent = t('w.error');
        save.disabled = false;
      }
    });
    replace(
      widget.root,
      h(
        'div',
        { class: 'wrap' },
        map.node,
        h(
          'div',
          { class: 'wcard' },
          places.map((p) => {
            const box = h('input', { type: 'checkbox', checked: picked.get(p.id) }) as HTMLInputElement;
            box.addEventListener('change', () => {
              picked.set(p.id, box.checked);
              map.update(places.map((x) => ({ ...x, muted: !picked.get(x.id) })));
            });
            return h(
              'label',
              { class: 'pick' },
              box,
              h(
                'span',
                null,
                h('strong', null, p.name),
                h(
                  'div',
                  { class: p.confidence < 0.6 ? 'meta low' : 'meta' },
                  [p.address, t('w.places.confidence', { n: Math.round(p.confidence * 100) })]
                    .filter(Boolean)
                    .join(' · '),
                ),
              ),
            );
          }),
        ),
        h('div', { class: 'actions' }, save, status),
      ),
    );
  },
});
