-- Applied to production before this repo existed; recorded verbatim from
-- supabase_migrations.schema_migrations so local history matches. Do not re-run.
create table public.workout_sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, date date not null, title text not null, category text not null check(category in ('Strength','Swim','Mobility','Cardio','Recovery')), minutes integer not null check(minutes between 0 and 1440), yards integer not null default 0 check(yards>=0), notes text not null default '', completed boolean not null default true);
create table public.recovery_checkins (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, date date not null, energy integer check(energy between 1 and 5), soreness integer check(soreness between 1 and 5), hips integer check(hips between 1 and 5), back integer check(back between 1 and 5), shoulders integer check(shoulders between 1 and 5), unique(user_id,date));
alter table public.workout_sessions enable row level security;
alter table public.recovery_checkins enable row level security;
create policy own_workouts on public.workout_sessions for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy own_checkins on public.recovery_checkins for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
revoke all on public.workout_sessions,public.recovery_checkins from anon;
grant select,insert,update,delete on public.workout_sessions,public.recovery_checkins to authenticated;
create index workouts_owner_date on public.workout_sessions(user_id,date);;
