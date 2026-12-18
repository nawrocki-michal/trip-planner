-- Published versions are kept privately in the database (only the current trip.json is public).
create table trip_versions (
  trip_id uuid not null references trips (id) on delete cascade,
  version integer not null,
  doc jsonb not null,
  published_at timestamptz not null default now(),
  primary key (trip_id, version)
);
alter table trip_versions enable row level security;
