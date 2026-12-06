-- Workout HQ foundation migration (ADDITIVE ONLY).
--
-- Preconditions (verified 2026-12-06 against production via the Management API):
--   migrations 20261206041540_workout_hq_initial and 20261206124207_activity_foundation
--   are applied; none of the existing tables has created_at; RLS is enabled.
--
-- This migration:
--   * never drops, renames or rewrites existing columns/rows
--   * uses IF NOT EXISTS everywhere so a partial re-run is safe
--   * enables RLS + owner policies on every new user-owned table
--
-- Apply only after reviewing docs/database.md ("Applying migrations").

begin;

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ------------------------------------------------- existing table extensions
alter table public.activities
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists source text,
  add column if not exists external_id text;

create unique index if not exists activities_user_source_external_uidx
  on public.activities (user_id, source, external_id) where external_id is not null;
create index if not exists activities_user_category_started_idx on public.activities (user_id, category, started_at desc);

drop trigger if exists activities_set_updated_at on public.activities;
create trigger activities_set_updated_at before update on public.activities
  for each row execute function public.set_updated_at();

alter table public.activity_sets
  add column if not exists created_at timestamptz not null default now();
create index if not exists activity_sets_activity_position_idx on public.activity_sets (activity_id, position);
create index if not exists activity_sets_user_exercise_idx on public.activity_sets (user_id, lower(exercise));

alter table public.recovery_checkins
  add column if not exists sleep_hours numeric(4,2) check (sleep_hours is null or (sleep_hours >= 0 and sleep_hours <= 24)),
  add column if not exists sleep_quality smallint check (sleep_quality is null or sleep_quality between 1 and 5),
  add column if not exists stress smallint check (stress is null or stress between 1 and 5),
  add column if not exists notes text,
  add column if not exists created_at timestamptz not null default now();

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  timezone text not null default 'America/New_York',
  units jsonb not null default '{"weight":"lb","distance":"mi","swim":"yd","temperature":"F"}',
  default_rest_seconds integer not null default 90 check (default_rest_seconds between 0 and 1800),
  training_preferences jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------- exercise library
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  kind text not null default 'weighted'
    check (kind in ('weighted','bodyweight','assisted','timed','swim','mobility','interval','round')),
  muscle_groups text[] not null default '{}',
  equipment text,
  unilateral boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);
create unique index if not exists exercises_user_name_uidx on public.exercises (user_id, lower(name));

create table if not exists public.exercise_aliases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  alias text not null,
  canonical_name text not null,
  category text not null check (category in
    ('Strength','Swimming','Cycling','Running','Mobility','Golf','Sauna','Steam','Unclassified')),
  created_at timestamptz not null default now()
);
create unique index if not exists exercise_aliases_user_alias_uidx on public.exercise_aliases (user_id, lower(alias));

-- ------------------------------------------------------ templates & plans
create table if not exists public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  category text not null check (category in
    ('Strength','Swimming','Cycling','Running','Mobility','Golf','Sauna','Steam')),
  -- validated at the application boundary (src/lib/validation/schemas.ts: templateStructure)
  structure jsonb not null default '{"blocks":[]}',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists workout_templates_user_idx on public.workout_templates (user_id, category);
drop trigger if exists workout_templates_set_updated_at on public.workout_templates;
create trigger workout_templates_set_updated_at before update on public.workout_templates
  for each row execute function public.set_updated_at();

create table if not exists public.training_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  starts_on date,
  ends_on date,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.planned_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  training_plan_id uuid references public.training_plans (id) on delete set null,
  scheduled_on date not null,
  category text not null check (category in
    ('Strength','Swimming','Cycling','Running','Mobility','Golf','Sauna','Steam')),
  title text not null,
  objective text,
  estimated_minutes integer check (estimated_minutes is null or estimated_minutes between 0 and 1440),
  -- planned targets; never overwritten by actual performance
  structure jsonb not null default '{"blocks":[]}',
  instructions text,
  warmup text,
  cooldown text,
  mobility text,
  recovery text,
  status text not null default 'planned' check (status in ('planned','completed','skipped')),
  completed_activity_id uuid,
  source text not null default 'user' check (source in ('user','api')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists planned_workouts_user_date_idx on public.planned_workouts (user_id, scheduled_on);
drop trigger if exists planned_workouts_set_updated_at on public.planned_workouts;
create trigger planned_workouts_set_updated_at before update on public.planned_workouts
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------- imports
create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null,
  status text not null default 'pending'
    check (status in ('pending','validated','raw_imported','normalized','failed')),
  dry_run boolean not null default false,
  source_row_count integer,
  raw_inserted integer not null default 0,
  raw_duplicates integer not null default 0,
  rejected_rows integer not null default 0,
  activities_upserted integer not null default 0,
  sets_upserted integer not null default 0,
  report jsonb not null default '{}',
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists import_batches_user_idx on public.import_batches (user_id, created_at desc);

alter table public.workout_import_rows
  add column if not exists import_batch_id uuid references public.import_batches (id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

-- ------------------------------------------------- external integrations
create table if not exists public.api_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  token_prefix text not null,          -- first chars, for display only
  token_hash text not null unique,     -- sha256 hex of the full token; token itself never stored
  scopes text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz
);
create index if not exists api_credentials_user_idx on public.api_credentials (user_id);

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  credential_id uuid references public.api_credentials (id) on delete set null,
  action text not null,
  resource text,
  resource_id text,
  status integer,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists audit_events_user_idx on public.audit_events (user_id, created_at desc);

create table if not exists public.api_idempotency_keys (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  request_hash text not null,
  status integer not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- ------------------------------------------------------------------ RLS
alter table public.profiles enable row level security;
alter table public.exercises enable row level security;
alter table public.exercise_aliases enable row level security;
alter table public.workout_templates enable row level security;
alter table public.training_plans enable row level security;
alter table public.planned_workouts enable row level security;
alter table public.import_batches enable row level security;
alter table public.api_credentials enable row level security;
alter table public.audit_events enable row level security;
alter table public.api_idempotency_keys enable row level security; -- server-only: no policies

do $$
declare t text;
begin
  foreach t in array array['profiles','exercises','exercise_aliases','workout_templates',
                           'training_plans','planned_workouts','import_batches']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_owner_all', t);
  end loop;
end $$;

-- api_credentials: owner can list, create and revoke; never delete others'
drop policy if exists api_credentials_owner_select on public.api_credentials;
create policy api_credentials_owner_select on public.api_credentials for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists api_credentials_owner_insert on public.api_credentials;
create policy api_credentials_owner_insert on public.api_credentials for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists api_credentials_owner_update on public.api_credentials;
create policy api_credentials_owner_update on public.api_credentials for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- audit_events: owner read-only (written by the server)
drop policy if exists audit_events_owner_select on public.audit_events;
create policy audit_events_owner_select on public.audit_events for select to authenticated
  using (user_id = (select auth.uid()));

-- explicit grants (Supabase defaults usually cover these; anon gets nothing)
revoke all on public.profiles, public.exercises, public.exercise_aliases, public.workout_templates,
  public.training_plans, public.planned_workouts, public.import_batches, public.api_credentials,
  public.audit_events, public.api_idempotency_keys from anon;
grant select, insert, update, delete on public.profiles, public.exercises, public.exercise_aliases,
  public.workout_templates, public.training_plans, public.planned_workouts, public.import_batches
  to authenticated;
grant select, insert, update on public.api_credentials to authenticated;
grant select on public.audit_events to authenticated;
-- the external API (server only) writes through service_role
grant select, insert, update, delete on public.profiles, public.exercises, public.exercise_aliases,
  public.workout_templates, public.training_plans, public.planned_workouts, public.import_batches,
  public.api_credentials, public.audit_events, public.api_idempotency_keys to service_role;

commit;
