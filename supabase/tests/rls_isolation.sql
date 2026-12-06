-- Cross-user isolation checks. Run against a NON-PRODUCTION database (local
-- `supabase start` or a dev project) after applying migrations:
--   psql "$DEV_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_isolation.sql
-- Everything runs in a transaction that is rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'rls-a@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'rls-b@example.test');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

insert into public.activities (id, user_id, category, title, started_at, completed, metrics)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Strength', 'A', now(), true, '{}');
insert into public.workout_templates (user_id, name, category) values ('00000000-0000-0000-0000-0000000000a1', 'T', 'Strength');

-- switch to user B
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);

do $$
begin
  if (select count(*) from public.activities) <> 0 then raise exception 'B can read A activities'; end if;
  if (select count(*) from public.workout_templates) <> 0 then raise exception 'B can read A templates'; end if;
  update public.activities set title = 'hijack' where id = '10000000-0000-0000-0000-000000000001';
  if found then raise exception 'B updated A activity'; end if;
  begin
    insert into public.activities (id, user_id, category, title, started_at, completed, metrics)
    values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', 'Strength', 'forged', now(), true, '{}');
    raise exception 'B inserted a row owned by A';
  exception when insufficient_privilege or check_violation then null;
  end;
  raise notice 'RLS isolation checks passed';
end $$;

rollback;
