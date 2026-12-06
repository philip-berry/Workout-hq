-- Golf courses the owner has played (for the Golf tab). Rounds stay in activities and are
-- matched to a course by name or alias at display time. Additive and idempotent: safe to re-run.
begin;

create table if not exists public.golf_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  country text not null default 'United States of America' check (length(trim(country)) between 1 and 100),
  region text check (region is null or length(trim(region)) between 1 and 100),
  aliases text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now()
);
create unique index if not exists golf_courses_user_name_uidx on public.golf_courses (user_id, lower(name));

alter table public.golf_courses enable row level security;
drop policy if exists golf_courses_select_own on public.golf_courses;
create policy golf_courses_select_own on public.golf_courses for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists golf_courses_insert_own on public.golf_courses;
create policy golf_courses_insert_own on public.golf_courses for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists golf_courses_update_own on public.golf_courses;
create policy golf_courses_update_own on public.golf_courses for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists golf_courses_delete_own on public.golf_courses;
create policy golf_courses_delete_own on public.golf_courses for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.golf_courses from anon;
grant select, insert, update, delete on public.golf_courses to authenticated;
grant select, insert, update, delete on public.golf_courses to service_role;

commit;
