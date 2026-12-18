-- Trip Planner: users, trips (brief + draft document), inspirations, places, geocoding cache, analytics.
-- The MCP server connects with a privileged role; RLS is enabled without policies so the
-- public (anon) API of Supabase cannot read any of it.

create table users (
  id text primary key,                 -- OAuth subject
  email text,
  created_at timestamptz not null default now()
);

create table trips (
  id uuid primary key,
  user_id text not null references users (id) on delete cascade,
  title text not null default '',
  brief jsonb not null,
  draft jsonb not null default '{}'::jsonb, -- partial TripDocument being built
  slug text unique,
  published_version integer not null default 0,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trips_user_idx on trips (user_id, updated_at desc);

create table inspirations (
  id uuid primary key,
  trip_id uuid not null references trips (id) on delete cascade,
  url text,
  platform text not null,
  author text,
  caption text not null default '',
  thumbnail_url text,
  created_at timestamptz not null default now()
);
create index inspirations_trip_idx on inspirations (trip_id, created_at);

create table places (
  trip_id uuid not null references trips (id) on delete cascade,
  id text not null,
  status text not null check (status in ('proposed', 'confirmed', 'rejected')),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (trip_id, id)
);

create table geocode_cache (
  provider text not null,
  query text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (provider, query)
);

create table events (
  id bigserial primary key,
  trip_slug text not null,
  kind text not null check (kind in ('open', 'cta_click', 'install')),
  placement text,
  author boolean not null default false,
  visitor text not null,
  day date not null,
  created_at timestamptz not null default now()
);
create index events_trip_idx on events (trip_slug, day);

alter table users enable row level security;
alter table trips enable row level security;
alter table inspirations enable row level security;
alter table places enable row level security;
alter table geocode_cache enable row level security;
alter table events enable row level security;
