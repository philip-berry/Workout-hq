-- Third-party integrations (Strava). Additive and idempotent: safe to re-run.
-- Tokens live in a table with RLS enabled and NO policies, so only the server
-- (service_role) can read them; they are additionally AES-GCM encrypted by the app.
begin;

create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  provider text not null check (provider in ('strava')),
  external_user_id text not null,
  display_name text,
  scopes text,
  status text not null default 'active' check (status in ('active', 'revoked', 'error')),
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text,
  webhook_subscription_id text
);
create unique index if not exists integration_connections_user_provider_uidx on public.integration_connections (user_id, provider);
create unique index if not exists integration_connections_provider_external_uidx on public.integration_connections (provider, external_user_id);
alter table public.integration_connections enable row level security;
drop policy if exists integration_connections_select_own on public.integration_connections;
create policy integration_connections_select_own on public.integration_connections
  for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.integration_tokens (
  connection_id uuid primary key references public.integration_connections(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.integration_tokens enable row level security;
-- intentionally no policies: browser roles can never read tokens

create table if not exists public.integration_events (
  id bigint generated always as identity primary key,
  provider text not null,
  user_id uuid references auth.users(id) on delete cascade,
  object_type text,
  object_id text,
  aspect_type text,
  payload jsonb not null default '{}',
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text,
  error text
);
create index if not exists integration_events_user_received_idx on public.integration_events (user_id, received_at desc);
alter table public.integration_events enable row level security;
drop policy if exists integration_events_select_own on public.integration_events;
create policy integration_events_select_own on public.integration_events
  for select to authenticated using (user_id = (select auth.uid()));

-- Lookups for Strava-linked activities (imported rows enriched by Strava keep their own source).
create index if not exists activities_strava_id_idx on public.activities (user_id, (metrics->'strava'->>'id')) where metrics ? 'strava';

revoke all on public.integration_connections, public.integration_tokens, public.integration_events from anon;
revoke all on public.integration_tokens from authenticated;
grant select on public.integration_connections, public.integration_events to authenticated;
grant select, insert, update, delete on public.integration_connections, public.integration_tokens, public.integration_events to service_role;
grant usage, select on all sequences in schema public to service_role;

commit;
