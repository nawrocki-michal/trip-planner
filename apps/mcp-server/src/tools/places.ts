import type { McpServer } from '@modelcontextprotocol/server';
import { applyAnswers, inspirationSignals } from '@trip-planner/onboarding';
import { kebab } from '@trip-planner/publish';
import { COUNTRIES, fieldValue } from '@trip-planner/schema';
import { z } from 'zod';
import { confidence, type GeoResult } from '../geo/geocoder.ts';
import {
  fetchThumbnail,
  normalizeLink,
  platformOf,
  resolveTiktokShortLink,
  tiktokAuthor,
  tiktokOEmbed,
} from '../ingest/tiktok.ts';
import type { Inspiration, StoredPlace, Trip } from '../store/types.ts';
import { ui } from '../widgets.ts';
import { fail, isResult, loadTrip, ok, type ToolEnv, TripId, withNextStep, withTrip } from './common.ts';

/** Public URL of a copied thumbnail (served by the edge from storage `media/`). */
export const mediaUrl = (origin: string, id: string, type: string) =>
  `${origin.replace(/\/$/, '')}/m/${id}.${type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'}`;

function biasPoint(trip: Trip): { lat: number; lng: number } | undefined {
  const dest = fieldValue(trip.brief, 'destination');
  if (dest?.lat !== undefined && dest.lng !== undefined) return { lat: dest.lat, lng: dest.lng };
  const base = fieldValue(trip.brief, 'stays')?.bases.find((b) => b.lat !== undefined && b.lng !== undefined);
  return base ? { lat: base.lat!, lng: base.lng! } : undefined;
}

const placeLine = (p: StoredPlace) =>
  `- ${p.data.name} [${p.id}] · ${p.data.category}${p.data.address ? ` · ${p.data.address}` : ''} · confidence ${Math.round(p.data.confidence * 100)}%`;

export function registerPlaceTools(server: McpServer, env: ToolEnv): void {
  server.registerTool(
    'add_inspiration',
    {
      title: 'Add an inspiration',
      description: [
        'Adds a saved TikTok (or another link, or a pasted description / list of places) to the trip.',
        'TikTok does not share video descriptions with apps: ask the user for the link AND the description (or the places from the video) and pass both, `url` and `text`, in one call.',
        'If you already saved the link without a description, call again with `inspiration_id` and `text` – the description is added to the same video, so places keep their link to it.',
        'Then YOU extract place names from the description and call propose_places with inspiration_id. Do not guess places that are not in the description.',
      ].join(' '),
      inputSchema: z.object({
        trip_id: TripId,
        url: z.string().url().optional().describe('Link to the video or post.'),
        text: z
          .string()
          .min(1)
          .max(4000)
          .optional()
          .describe('Description or list of places pasted by the user.'),
        inspiration_id: z
          .string()
          .uuid()
          .optional()
          .describe('Add `text` to an inspiration saved earlier (from a previous add_inspiration).'),
      }),
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async ({ trip_id, url, text, inspiration_id }) => {
      if (!url && !text) return fail('Provide url or text.');
      return withTrip(env, trip_id, async (trip) => {
        let insp: Inspiration;
        if (inspiration_id) {
          if (!text) return fail('With inspiration_id, pass the description the user pasted as `text`.');
          const existing = (await env.repo.listInspirations(trip_id)).find((i) => i.id === inspiration_id);
          if (!existing)
            return fail(
              `Inspiration ${inspiration_id} is not in this trip. Call add_inspiration with url and text instead.`,
            );
          const caption = [existing.caption, text].filter(Boolean).join('\n').slice(0, 6000);
          insp = (await env.repo.updateInspirationCaption(trip_id, inspiration_id, caption))!;
        } else {
          let link = url ? normalizeLink(url) : null;
          if (url && !link)
            return fail(
              `This does not look like a public link (https, with a domain name): ${url}. Ask for a link or paste the description as text.`,
            );
          const platform = link ? platformOf(link) : 'manual';
          if (!platform) return fail(`This does not look like a link: ${url}`);

          let caption = text ?? '';
          let author: string | null = null;
          let thumbnail: string | null = null;
          const id = env.newId();
          if (link && platform === 'tiktok') {
            link = (await resolveTiktokShortLink(link, env.fetch).catch(() => null)) ?? link;
            author = tiktokAuthor(link);
            const oe = await tiktokOEmbed(link, env.fetch).catch(() => null);
            if (oe) {
              caption = [oe.caption, text].filter(Boolean).join('\n');
              author = oe.author ?? author;
              if (oe.thumbnail_url) {
                const img = await fetchThumbnail(oe.thumbnail_url, env.fetch).catch(() => null);
                if (img) {
                  const ext = mediaUrl('', id, img.type).split('.').pop();
                  await env.blobs.put(`media/${id}.${ext}`, img.body, img.type);
                  thumbnail = mediaUrl(env.config.APP_ORIGIN, id, img.type);
                }
              }
            }
          }
          insp = await env.repo.addInspiration({
            id,
            trip_id,
            url: link,
            platform,
            author,
            caption,
            thumbnail_url: thumbnail,
          });
        }

        const all = await env.repo.listInspirations(trip_id);
        const r = applyAnswers(trip.brief, [{ field: 'inspirations', value: true }], {
          now: env.now(),
          source: 'inspiration',
        });
        await env.repo.updateTrip(env.user.id, trip_id, { brief: r.brief });
        const signals = inspirationSignals(
          all.map((i) => i.caption),
          r.brief,
        );

        const lines = [
          inspiration_id
            ? `Description added to inspiration ${insp.id}.`
            : `Inspiration saved (inspiration_id: ${insp.id}, no. ${all.length} in this trip).`,
          insp.caption
            ? `Description: ${insp.caption}`
            : 'No description: TikTok does not share it with apps.',
          insp.author ? `Author: @${insp.author}` : null,
          signals.length
            ? `Signals from the inspirations – ask the user to confirm and save the answer with update_brief:\n${signals.map((s) => `- ${s.question} (${s.field} = ${JSON.stringify(s.value)})`).join('\n')}`
            : null,
        ];
        const next = insp.caption
          ? `Extract the names of specific places from the description (restaurants, viewpoints, beaches, attractions) and call propose_places with inspiration_id: ${insp.id}. Do not guess places that are not in the description.`
          : `Ask the user to paste the video's description or the places shown in it, then call add_inspiration with inspiration_id: ${insp.id} and text (the same video, not a new one). Do not guess places.`;
        const [t, data] = withNextStep(
          lines.filter(Boolean).join('\n\n'),
          { trip_id, inspiration: insp, signals },
          next,
        );
        return ok(t, data);
      });
    },
  );

  server.registerTool(
    'propose_places',
    {
      _meta: ui('places_review'),
      title: 'Propose places',
      description:
        'Geocodes place names you extracted (from an inspiration or the conversation) and stores them as proposals with a confidence score. Show the list to the user and ask which are right; then call confirm_places. Low confidence (< 60%) usually means a wrong match: say so.',
      inputSchema: z.object({
        trip_id: TripId,
        inspiration_id: z.string().uuid().optional(),
        candidates: z
          .array(
            z.object({
              name: z
                .string()
                .trim()
                .min(2)
                .max(80)
                .describe('Place name as written, e.g. "Pastéis de Belém".'),
              hint: z
                .string()
                .trim()
                .max(80)
                .optional()
                .describe('City or area only, e.g. "Almada". Not a description of the place.'),
            }),
          )
          .min(1)
          .max(15),
      }),
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async ({ trip_id, inspiration_id, candidates }) => {
      return withTrip(env, trip_id, async (trip) => {
        const existing = await env.repo.listPlaces(trip_id);
        const budget = env.config.GEOCODE_LIMIT_PER_TRIP - existing.length;
        if (budget <= 0)
          return fail(`The limit of ${env.config.GEOCODE_LIMIT_PER_TRIP} places per trip has been reached.`);
        const near = biasPoint(trip);
        const destName = fieldValue(trip.brief, 'destination')?.name;
        const taken = new Set(existing.map((p) => p.id));
        const proposed: StoredPlace[] = [];
        const notFound: string[] = [];
        // A failed lookup (provider or cache down) is not "not found": telling the model to rename the
        // place sends it after the wrong fix.
        const lookupFailed: string[] = [];

        for (const c of candidates.slice(0, budget)) {
          const q = {
            name: c.name,
            ...(c.hint || destName ? { hint: c.hint ?? destName } : {}),
            ...(near ? { near } : {}),
          };
          let results: GeoResult[] = [];
          try {
            results = await env.geocoder.search(q);
          } catch (err) {
            console.error('[geocode]', err);
            lookupFailed.push(c.name);
            continue;
          }
          const best = results.map((r) => ({ r, conf: confidence(q, r) })).sort((a, b) => b.conf - a.conf)[0];
          if (!best) {
            notFound.push(c.name);
            continue;
          }
          // Names without Latin letters (e.g. 東京タワー) kebab to '' → fall back to "place".
          const base = kebab(c.name) || 'place';
          let id = base;
          for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
          taken.add(id);
          proposed.push({
            id,
            trip_id,
            status: 'proposed',
            data: {
              id,
              name: c.name,
              lat: best.r.lat,
              lng: best.r.lng,
              category: best.r.category,
              ...(best.r.address ? { address: best.r.address.slice(0, 160) } : {}),
              provider_ids: { [best.r.provider]: best.r.provider_id },
              inspirations: [],
              confidence: best.conf,
              query: c.name,
              ...(inspiration_id ? { inspiration_id } : {}),
            },
          });
        }
        await env.repo.upsertPlaces(trip_id, proposed);

        // "I don't know where yet" (onboarding §3): group proposals into candidate directions.
        let directions: { name: string; count: number }[] = [];
        if (!fieldValue(trip.brief, 'destination')) {
          const all = [...existing, ...proposed].filter((p) => p.status !== 'rejected');
          const byArea = new Map<string, number>();
          for (const p of all) {
            const parts = (p.data.address ?? '')
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean);
            const area = parts.at(-1) ?? 'unknown';
            byArea.set(area, (byArea.get(area) ?? 0) + 1);
          }
          directions = [...byArea.entries()]
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 3);
        }

        const text = [
          proposed.length
            ? `Proposals (${proposed.length}):\n${proposed.map(placeLine).join('\n')}`
            : lookupFailed.length
              ? 'No places proposed yet.'
              : 'No places found.',
          lookupFailed.length
            ? `Lookup failed on the server (temporary error, not a problem with the names): ${lookupFailed.join(', ')}. Call propose_places again with exactly these candidates; do not rename them or add the city.`
            : null,
          notFound.length
            ? `Not found: ${notFound.join(', ')}. Ask for a more precise name or the city.`
            : null,
          directions.length
            ? `Destinations from the inspirations: ${directions.map((d) => `${d.name} (${d.count})`).join(', ')}. Suggest 2–3 destinations to the user; save the choice as destination.`
            : null,
          'If the user already asked for these places (their inspiration or must-see list), confirm the right matches with confirm_places without asking again; otherwise show the list and ask which places are right, then confirm_places.',
        ];
        return ok(text.filter(Boolean).join('\n\n'), {
          trip_id,
          places: proposed.map((p) => ({ ...p.data, status: p.status })),
          not_found: notFound,
          lookup_failed: lookupFailed,
          directions,
        });
      });
    },
  );

  server.registerTool(
    'confirm_places',
    {
      title: 'Confirm places',
      description:
        'Marks proposed places as confirmed (they go on the map in the app and can be used in the plan via place_id) or rejected.',
      inputSchema: z.object({
        trip_id: TripId,
        place_ids: z.array(z.string()).max(60).default([]),
        rejected: z.array(z.string()).max(60).default([]),
      }),
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ trip_id, place_ids, rejected }) => {
      return withTrip(env, trip_id, async (trip) => {
        const okCount = await env.repo.setPlaceStatus(trip_id, place_ids, 'confirmed');
        await env.repo.setPlaceStatus(trip_id, rejected, 'rejected');
        const confirmed = await env.repo.listPlaces(trip_id, 'confirmed');
        const r = applyAnswers(
          trip.brief,
          [{ field: 'must_see', value: [...new Set(confirmed.map((p) => p.data.name))].slice(0, 30) }],
          { now: env.now(), source: 'inspiration' },
        );
        await env.repo.updateTrip(env.user.id, trip_id, { brief: r.brief });
        const unknown = place_ids.length - okCount;
        return ok(
          [
            `Confirmed places (${confirmed.length}):\n${confirmed.map(placeLine).join('\n')}`,
            unknown > 0 ? `Skipped ${unknown} unknown ids.` : null,
            'The places will go on the map in the app; refer to them in the plan by place_id.',
          ]
            .filter(Boolean)
            .join('\n\n'),
          { trip_id, places: confirmed.map((p) => p.data) },
        );
      });
    },
  );

  server.registerTool(
    'list_places',
    {
      _meta: ui('places_map'),
      title: 'Places in the trip',
      description:
        'Lists confirmed places of the trip with coordinates (and proposals still waiting for a decision).',
      inputSchema: z.object({ trip_id: TripId }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ trip_id }) => {
      const trip = await loadTrip(env, trip_id);
      if (isResult(trip)) return trip;
      const all = await env.repo.listPlaces(trip_id);
      const confirmed = all.filter((p) => p.status === 'confirmed');
      const pending = all.filter((p) => p.status === 'proposed');
      const country = fieldValue(trip.brief, 'destination')?.countries?.[0];
      return ok(
        [
          confirmed.length
            ? `Confirmed (${confirmed.length}):\n${confirmed.map(placeLine).join('\n')}`
            : 'No confirmed places.',
          pending.length
            ? `Waiting for a decision (${pending.length}):\n${pending.map(placeLine).join('\n')}`
            : null,
        ]
          .filter(Boolean)
          .join('\n\n'),
        {
          trip_id,
          country: country ? (COUNTRIES[country]?.name ?? country) : null,
          places: confirmed.map((p) => p.data),
          pending: pending.map((p) => p.data),
        },
      );
    },
  );
}
