-- Applied to production before this repo existed; recorded verbatim from
-- supabase_migrations.schema_migrations so local history matches. Do not re-run.
create table public.activities (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, category text not null check(category in ('Strength','Swimming','Cycling','Running','Mobility','Golf','Sauna','Steam','Unclassified')), title text not null, started_at timestamptz not null default now(), duration_seconds integer check(duration_seconds>=0), completed boolean not null default false, metrics jsonb not null default '{}', notes text not null default '', unique(id,user_id));
create table public.activity_sets (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid(), activity_id uuid not null, exercise text not null, position integer not null check(position>=0), reps numeric, weight_kg numeric, duration_seconds numeric, distance_m numeric, metrics jsonb not null default '{}', notes text not null default '', foreign key(activity_id,user_id) references public.activities(id,user_id) on delete cascade);
create table public.workout_import_rows (user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, source text not null, row_number integer not null, raw_record jsonb not null, primary key(user_id,source,row_number));
alter table public.activities enable row level security;
alter table public.activity_sets enable row level security;
alter table public.workout_import_rows enable row level security;
create policy own_activities on public.activities for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy own_sets on public.activity_sets for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy own_import on public.workout_import_rows for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
revoke all on public.activities,public.activity_sets,public.workout_import_rows from anon;
grant select,insert,update,delete on public.activities,public.activity_sets,public.workout_import_rows to authenticated;
create index activities_owner_date on public.activities(user_id,started_at desc);
create index sets_owner_activity on public.activity_sets(user_id,activity_id);;
