-- Yearly training totals from years without per-session records (e.g. a personal
-- spreadsheet). These are summaries, not sessions: they never create activities.
-- Additive and idempotent: safe to re-run.
begin;

create table if not exists public.yearly_totals (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  year integer not null check (year between 1950 and 2100),
  category text not null check (category in ('Strength', 'Swimming', 'Cycling', 'Running', 'Mobility', 'Golf', 'Sauna', 'Steam', 'Unclassified')),
  distance_m numeric check (distance_m >= 0),
  duration_seconds integer check (duration_seconds >= 0),
  sessions integer check (sessions >= 0),
  source text not null default 'manual',
  raw jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (user_id, year, category)
);
alter table public.yearly_totals enable row level security;
drop policy if exists yearly_totals_select_own on public.yearly_totals;
create policy yearly_totals_select_own on public.yearly_totals for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists yearly_totals_insert_own on public.yearly_totals;
create policy yearly_totals_insert_own on public.yearly_totals for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists yearly_totals_update_own on public.yearly_totals;
create policy yearly_totals_update_own on public.yearly_totals for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists yearly_totals_delete_own on public.yearly_totals;
create policy yearly_totals_delete_own on public.yearly_totals for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.yearly_totals from anon;
grant select, insert, update, delete on public.yearly_totals to authenticated;
grant select, insert, update, delete on public.yearly_totals to service_role;

commit;
