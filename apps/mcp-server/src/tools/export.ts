import type { McpServer } from '@modelcontextprotocol/server';
import { formatDateRange } from '@trip-planner/i18n';
import { TripDocument, TripPlan } from '@trip-planner/schema';
import { z } from 'zod';
import { projectPlan } from '../plan.ts';
import { fail, isResult, loadTrip, ok, type ToolEnv, TripId, withNextStep } from './common.ts';
import { checkTrip } from './planning.ts';

const EXPORT_STEP =
  "Give the user a short summary from this result: the days in one line each, the `assumptions` to confirm (field: value) and the `next_actions` that require approval. The full plan is the JSON in this result (second text block, also structured content). Before acting on it, confirm the items in `assumptions` with the user. Never act on a `next_actions` item with `requires_approval: true` without the user's explicit yes.";

export function registerExportTools(server: McpServer, env: ToolEnv): void {
  const origin = env.config.APP_ORIGIN.replace(/\/$/, '');

  server.registerTool(
    'export_plan',
    {
      title: 'Export the plan as data',
      description: [
        'Returns the whole trip as validated JSON (schema: docs/plan.schema.json, plan_version 1): dates, party, budget,',
        'days with A/B/C options, stay, flight and activity ideas with prices as numbers where known, tickets, checklist,',
        'places and sources, plus `assumptions` (what the planner assumed – confirm it with the user first) and',
        '`next_actions` (what is left to do; `requires_approval: true` = costs money or needs personal data, never act on it',
        "without the user's explicit yes). Use it when the user or another agent needs the plan as data, or when NEXT STEP says so.",
        'Works once at least one day is saved. Read-only: changes go through update_day and save_module.',
      ].join(' '),
      inputSchema: z.object({ trip_id: TripId }),
      outputSchema: TripPlan.extend({ next_step: z.string() }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ trip_id }) => {
      const trip = await loadTrip(env, trip_id);
      if (isResult(trip)) return trip;
      if (!trip.draft.days?.length)
        return fail(
          ...withNextStep(
            'The plan has no days yet, so there is nothing to export.',
            { trip_id },
            trip.brief.stage === 'ready' || trip.brief.stage === 'generated'
              ? `Call get_planning_context (trip_id: ${trip_id}), then save_itinerary, then export_plan.`
              : `The brief is not ready. Call get_next_questions (trip_id: ${trip_id}).`,
          ),
        );
      const checked = await checkTrip(env, trip);
      if (!checked.doc || checked.problems.length)
        return fail(
          ...withNextStep(
            `The plan does not pass validation:\n${checked.text}`,
            { problems: checked.problems },
            'Fix the problems listed above (save_itinerary, update_day or save_module) without asking the user, then call export_plan again.',
          ),
        );
      const doc = TripDocument.parse(checked.doc);
      const published = Boolean(trip.slug && trip.published_version > 0);
      const plan = projectPlan({
        trip_id,
        brief: trip.brief,
        doc,
        status: published ? 'published' : trip.draft.previewed_at ? 'previewed' : 'draft',
        version: published ? trip.published_version : null,
        url: published ? `${origin}/t/${trip.slug}` : null,
        preview_url: trip.draft.preview_slug ? `${origin}/t/${trip.draft.preview_slug}?a=1` : null,
        now: env.now(),
      });
      const approval = plan.next_actions.filter((a) => a.requires_approval).length;
      const text = [
        `${plan.trip.title} – ${formatDateRange(plan.trip.dates.start, plan.trip.dates.end)}, ${plan.days.length} days (status: ${plan.status}${plan.url ? `, ${plan.url}` : ''}).`,
        `Assumptions to confirm: ${plan.assumptions.length}. Next actions: ${plan.next_actions.length}, of which ${approval} require the user's approval.`,
        ...(plan.preview_url && !published
          ? [`Private app preview (not published, not the link to share): ${plan.preview_url}`]
          : []),
        'The full plan (TripPlan, plan_version 1) follows as JSON in the next text block.',
      ].join('\n');
      // Plan-only trips get the data and a private app preview in one go: the agent posts the
      // summary, people open the link. Publishing stays a separate decision of the user.
      const step =
        trip.brief.output === 'plan' && !published && plan.preview_url
          ? `${EXPORT_STEP} Include the private app preview link (${plan.preview_url}) in the same reply, so people can open the plan as an app; say it is a private preview, not published. Publish (publish_app) only when the user explicitly asks.`
          : trip.brief.output === 'plan' && !published
            ? `Do not reply yet: call preview_app (trip_id: ${trip_id}) for a private preview of the trip app (nothing is published), then reply once with the summary and the preview link. ${EXPORT_STEP}`
            : EXPORT_STEP;
      // Hosts that hand the model only the text (no structuredContent) still get the data, as the
      // MCP spec recommends for tools with an outputSchema.
      const result = ok(...withNextStep(text, plan, step));
      result.content.push({ type: 'text', text: JSON.stringify(plan) });
      return result;
    },
  );
}
