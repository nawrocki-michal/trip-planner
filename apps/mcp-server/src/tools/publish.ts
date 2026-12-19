import type { McpServer } from '@modelcontextprotocol/server';
import { formatDateRange } from '@trip-planner/i18n';
import { nextQuestions } from '@trip-planner/onboarding';
import { createSlug, publishTrip } from '@trip-planner/publish';
import { renderTripImages } from '@trip-planner/publish/og';
import { TripDocument } from '@trip-planner/schema';
import { z } from 'zod';
import { checkQuality } from '../quality.ts';
import { fail, ok, type ToolEnv, TripId, withNextStep, withTrip } from './common.ts';
import { outline, questionsPayload } from './onboarding.ts';
import { checkTrip, missingModules } from './planning.ts';

export function registerPublishTools(server: McpServer, env: ToolEnv): void {
  const origin = env.config.APP_ORIGIN.replace(/\/$/, '');

  server.registerTool(
    'preview_app',
    {
      title: 'Preview the app',
      description:
        'Builds a private preview of the trip app and returns its link plus a quality report (missing days or modules, facts without sources). Use it after saving the plan and modules, and fix warnings before publish_app. The preview link is not the final link to share.',
      inputSchema: z.object({ trip_id: TripId }),
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ trip_id }) => {
      return withTrip(env, trip_id, async (trip) => {
        const checked = await checkTrip(env, trip);
        if (!checked.doc || checked.problems.length)
          return fail(`The app does not pass validation:\n${checked.text}`, { problems: checked.problems });
        const doc = TripDocument.parse(checked.doc);
        const quality = checkQuality(doc, trip.brief);
        const slug = trip.draft.preview_slug ?? createSlug('preview');
        await env.repo.updateTrip(env.user.id, trip_id, {
          draft: { ...trip.draft, preview_slug: slug, previewed_at: env.now().toISOString() },
        });
        const res = await publishTrip({ doc, store: env.blobs, slug, now: env.now() });
        if (!res.ok) return fail(res.text);
        const url = `${origin}/t/${slug}?a=1`;
        const report = [
          ...quality.errors.map((e) => `- ERROR: ${e}`),
          ...quality.warnings.map((w) => `- ${w}`),
        ];
        return ok(
          ...withNextStep(
            [
              `Preview: ${url}`,
              `${doc.days.length} days, tabs: Plan${doc.tabs.map((t) => `, ${t.label}`).join('')}.`,
              report.length
                ? `To fix before publishing:\n${report.join('\n')}`
                : 'Quality check: no remarks.',
            ].join('\n\n'),
            {
              trip_id,
              preview_url: url,
              quality,
              tabs: doc.tabs.map((t) => t.label),
              days: doc.days.length,
            },
            quality.errors.length
              ? 'First fix the errors from the report (save_itinerary, update_day or save_module), then preview_app again.'
              : trip.brief.output === 'plan'
                ? `Reply once: the summary from export_plan (the days, the assumptions to confirm, what needs approval) and this private preview link: ${url} (not published; not the final link). Do not publish on your own: publish_app (trip_id: ${trip_id}) only when the user explicitly asks.`
                : `Write one short sentence: the app preview and the "Publish" button are in the Trip Planner form above (preview link: ${url}). Do not publish on your own. If the user writes in chat to publish – publish_app (trip_id: ${trip_id}); if they want changes – update_day or save_module, then preview_app.`,
          ),
          { doc },
        );
      });
    },
  );

  // Read by the Trip Planner form only (one window for the whole flow): what is saved so far,
  // the preview once preview_app ran, and the link once published.
  server.registerTool(
    'trip_progress',
    {
      _meta: { ui: { visibility: ['app'] } },
      title: 'Plan progress (form)',
      description:
        'Internal: used only by the Trip Planner form to show progress. Never call it yourself – follow NEXT STEP instead.',
      inputSchema: z.object({ trip_id: TripId }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ trip_id }) => {
      const trip = await env.repo.getTrip(env.user.id, trip_id);
      if (!trip) return fail(`Trip ${trip_id} not found.`);
      const days = trip.draft.days?.length ?? 0;
      const missing = days ? missingModules(trip, trip.draft) : [];
      const previewed = Boolean(trip.draft.previewed_at && trip.draft.preview_slug);
      const checked = previewed ? await checkTrip(env, trip) : null;
      const doc = checked?.doc && !checked.problems.length ? TripDocument.parse(checked.doc) : null;
      const url = trip.slug ? `${origin}/t/${trip.slug}` : null;
      return ok(
        `Stage: ${trip.brief.stage}, days: ${days}, missing modules: ${missing.join(', ') || 'none'}.`,
        {
          trip_id,
          stage: trip.brief.stage,
          // Where the interview stands (read-only, nothing recorded): a reopened form resumes here.
          interview: {
            trip_id,
            ...questionsPayload(nextQuestions(trip.brief)),
            outline: outline(trip.brief),
          },
          days,
          missing_modules: missing,
          previewed_at: trip.draft.previewed_at ?? null,
          preview_url: trip.draft.preview_slug ? `${origin}/t/${trip.draft.preview_slug}?a=1` : null,
          quality: doc ? checkQuality(doc, trip.brief) : null,
          published:
            url && doc
              ? {
                  url,
                  version: trip.published_version,
                  share_text: `${doc.meta.title} – ${formatDateRange(doc.meta.dates.start, doc.meta.dates.end)}. Plan, options for every day and a pre-trip checklist: ${url}`,
                }
              : null,
        },
        doc ? { doc } : undefined,
      );
    },
  );

  server.registerTool(
    'publish_app',
    {
      title: 'Publish the app',
      description:
        'Publishes the trip app under its permanent link (the same link for every later version) with a link preview image. Call only after the user saw the preview and agreed. Returns the link to share with the travel companions.',
      inputSchema: z.object({ trip_id: TripId }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ trip_id }) => {
      return withTrip(env, trip_id, async (trip) => {
        const checked = await checkTrip(env, trip);
        if (!checked.doc || checked.problems.length)
          return fail(`The app does not pass validation:\n${checked.text}`, { problems: checked.problems });
        const doc = TripDocument.parse(checked.doc);
        const quality = checkQuality(doc, trip.brief);
        if (quality.errors.length)
          return fail(`Cannot publish:\n${quality.errors.map((e) => `- ${e}`).join('\n')}`, {
            quality,
          });
        const res = await publishTrip({
          doc,
          store: env.blobs,
          ...(trip.slug ? { slug: trip.slug } : {}),
          // allocated under the trip lock from the database, so versions never collide
          version: trip.published_version + 1,
          now: env.now(),
          renderImages: renderTripImages,
        });
        if (!res.ok) return fail(res.text);
        await env.repo.saveVersion(trip_id, res.version, res.doc);
        await env.repo.setPublished(env.user.id, trip_id, res.slug, res.version);
        await env.repo.logTripEvent(trip_id, 'published', env.now());
        const url = `${origin}/t/${res.slug}`;
        const share = `${doc.meta.title} – ${formatDateRange(doc.meta.dates.start, doc.meta.dates.end)}. Plan, options for every day and a pre-trip checklist: ${url}`;
        const text = [
          `Published${res.version > 1 ? ` (version ${res.version}, same link)` : ''}: ${url}`,
          `Author link (your own visits are not counted in the stats): ${url}?a=1`,
          `Suggested message for your travel companions:\n${share}`,
          'On your phone: open the link and tap "Add to Home Screen" – it works offline too.',
          quality.warnings.length
            ? `Notes for the next version:\n${quality.warnings.map((w) => `- ${w}`).join('\n')}`
            : null,
        ]
          .filter(Boolean)
          .join('\n\n');
        return ok(
          ...withNextStep(
            text,
            { trip_id, url, author_url: `${url}?a=1`, version: res.version, share_text: share },
            'Give the user the link and the suggested message for their companions (ready to copy). Changes later: update_day or save_module, then publish_app – the link stays the same.',
          ),
        );
      });
    },
  );

  server.registerTool(
    'list_trips',
    {
      title: 'Your trips',
      description:
        "Lists the user's trips with their stage and published link. Use it to continue an earlier trip.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const trips = await env.repo.listTrips(env.user.id);
      if (!trips.length) return ok('You have no trips yet. Start with start_trip.', { trips: [] });
      const rows = trips.map((t) => ({
        trip_id: t.id,
        title: t.title || '(untitled)',
        stage: t.brief.stage,
        url: t.slug ? `${origin}/t/${t.slug}` : null,
        version: t.published_version,
        updated_at: t.updated_at,
      }));
      return ok(
        rows
          .map(
            (r) =>
              `- ${r.title} · stage: ${r.stage}${r.url ? ` · ${r.url} (v${r.version})` : ''} · trip_id: ${r.trip_id}`,
          )
          .join('\n'),
        { trips: rows },
      );
    },
  );
}
