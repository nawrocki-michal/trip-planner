/**
 * Beta metrics (ROADMAP, Phase 7): funnel from onboarding to a published link and the viral
 * loop (recipients per trip, CTA clicks). Usage:
 *   DATABASE_URL=… node src/metrics.ts [--since 2027-01-01]
 */
import { parseArgs } from 'node:util';
import postgres from 'postgres';

export interface BetaMetrics {
  since: string;
  trips_started: number;
  trips_published: number;
  /** Share of started onboardings that ended with a published app (goal ≥ 50%). */
  publish_rate: number;
  /** Median minutes from start_trip to the first value (core questions answered). */
  median_minutes_to_first_value: number | null;
  /** Median minutes from start_trip to the first publication. */
  median_minutes_to_publish: number | null;
  /**
   * Average recipients (not the author) per published trip. Visitor hashes rotate daily, so a
   * trip's recipients = distinct visitors on its busiest day (a lower bound, never day-summed).
   */
  avg_recipients_per_trip: number | null;
  /** Share of published trips with at least 2 recipients besides the author (goal: average ≥ 2). */
  trips_with_2plus_recipients: number | null;
  cta_clicks: number;
  landing_visits_from_trips: number;
}

export async function betaMetrics(sql: postgres.Sql, since: string): Promise<BetaMetrics> {
  const [f] = await sql<
    { started: number; published: number; ttfv: number | null; ttp: number | null }[]
  >`with s as (select trip_id, min(at) at from trip_events where kind = 'started' and at >= ${since} group by trip_id),
        v as (select trip_id, min(at) at from trip_events where kind = 'core_done' group by trip_id),
        p as (select trip_id, min(at) at from trip_events where kind = 'published' group by trip_id)
    select count(s.trip_id)::int started,
           count(p.trip_id)::int published,
           percentile_cont(0.5) within group (order by extract(epoch from v.at - s.at) / 60) ttfv,
           percentile_cont(0.5) within group (order by extract(epoch from p.at - s.at) / 60) ttp
    from s left join v using (trip_id) left join p using (trip_id)`;

  const [r] = await sql<{ avg: number | null; two_plus: number | null }[]>`
    with pub as (select distinct t.slug from trips t join trip_events te on te.trip_id = t.id
                 where te.kind = 'published' and te.at >= ${since} and t.slug is not null),
         rec as (
           select pub.slug, coalesce(max(d.n), 0)::int n
           from pub left join (
             select trip_slug, day, count(distinct visitor) n from events
             where kind = 'open' and not author group by trip_slug, day
           ) d on d.trip_slug = pub.slug
           group by pub.slug)
    select avg(n)::float avg, avg(case when n >= 2 then 1 else 0 end)::float two_plus from rec`;

  const [e] = await sql<{ cta: number; landing: number }[]>`
    select count(*) filter (where kind = 'cta_click')::int cta,
           count(*) filter (where kind = 'landing')::int landing
    from events where day >= ${since}`;

  const round = (x: number | null, d = 1) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);
  return {
    since,
    trips_started: f!.started,
    trips_published: f!.published,
    publish_rate: f!.started ? round(f!.published / f!.started, 3)! : 0,
    median_minutes_to_first_value: round(f!.ttfv),
    median_minutes_to_publish: round(f!.ttp),
    avg_recipients_per_trip: round(r!.avg),
    trips_with_2plus_recipients: round(r!.two_plus, 3),
    cta_clicks: e!.cta,
    landing_visits_from_trips: e!.landing,
  };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { since: { type: 'string', default: '2000-01-01' } } });
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL');
  const sql = postgres(process.env.DATABASE_URL, { max: 1 });
  console.table(await betaMetrics(sql, values.since!));
  await sql.end();
}
