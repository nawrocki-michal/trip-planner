-- Funnel events for beta metrics: when a trip reached each onboarding stage and got published.
create table trip_events (
  id bigserial primary key,
  trip_id uuid not null references trips (id) on delete cascade,
  kind text not null check (kind in ('started', 'core_done', 'details', 'ready', 'generated', 'published')),
  at timestamptz not null default now()
);
create index trip_events_trip_idx on trip_events (trip_id, kind);
alter table trip_events enable row level security;

-- Landing visits (from the CTA in trip apps) are analytics events too.
alter table events drop constraint events_kind_check;
alter table events add constraint events_kind_check check (kind in ('open', 'cta_click', 'install', 'landing'));
