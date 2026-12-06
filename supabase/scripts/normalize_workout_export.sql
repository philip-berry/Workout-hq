-- Workout HQ: normalize raw imported rows into activities + activity_sets.
--
-- Run in the Supabase SQL editor (runs as postgres) AFTER the raw rows are in
-- public.workout_import_rows. Safe to run any number of times:
--   * ids are deterministic UUID v5 values (same namespace and keys as
--     src/lib/import/normalize.ts, so the browser import and this script can
--     never create duplicates of each other);
--   * every insert is ON CONFLICT (id) DO NOTHING, so existing rows, including
--     ones edited in the app, are never overwritten;
--   * nothing is deleted or updated, and auth is only read (never written).
-- Each user's rows produce rows owned by that same user_id, so the existing
-- user-level RLS policies protect them.
--
-- Mapping (one row in = one activity_set out):
--   activity  = one per (user, source, Date string, category); started_at is
--               the source timestamp with its offset; duration stays null.
--   visit     = all categories sharing a Date string share metrics.activity_group.
--   set       = reps / weight_kg / duration_seconds / distance_m, where the
--               export's "0.0" (= field not used) becomes NULL. Raw values stay
--               in workout_import_rows.raw_record; incline, resistance,
--               multiplier and the raw warm-up flag are copied to
--               metrics.source; isWarmup -> metrics.set_type / is_warmup.
--   category  = the conservative rules in src/lib/import/classify.ts; anything
--               uncertain becomes 'Unclassified' for review.
-- Rows whose Date has no timezone offset are skipped (raw rows are kept).
--
-- The last statement returns the reconciliation report.

BEGIN;

-- uuid-ossp ships with every Supabase project (schema "extensions"); this is a
-- no-op there.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
    WHERE i.indrelid = 'public.activities'::regclass AND i.indisunique AND i.indnatts = 1 AND a.attname = 'id'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
    WHERE i.indrelid = 'public.activity_sets'::regclass AND i.indisunique AND i.indnatts = 1 AND a.attname = 'id'
  ) THEN
    RAISE EXCEPTION 'activities.id and activity_sets.id must be unique for an idempotent import; nothing was changed';
  END IF;
END $$;

CREATE TEMP TABLE _whq_norm ON COMMIT DROP AS
WITH raw AS (
  SELECT
    r.user_id,
    r.source,
    r.row_number,
    btrim(coalesce(r.raw_record ->> 'Date', ''))     AS date_raw,
    btrim(coalesce(r.raw_record ->> 'Exercise', '')) AS exercise,
    nullif(btrim(coalesce(r.raw_record ->> 'index', '')), '') AS source_index,
    nullif(btrim(coalesce(r.raw_record ->> 'Note', '')), '')  AS note,
    r.raw_record -> 'isWarmup' AS warmup_raw,
    lower(btrim(coalesce(r.raw_record ->> 'isWarmup', ''))) AS warmup_txt,
    -- numbers: anything that is not a plain number becomes NULL (never 0)
    CASE WHEN btrim(r.raw_record ->> 'Reps')        ~ '^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$' THEN btrim(r.raw_record ->> 'Reps')::numeric END        AS reps,
    CASE WHEN btrim(r.raw_record ->> 'Weight(kg)')  ~ '^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$' THEN btrim(r.raw_record ->> 'Weight(kg)')::numeric END  AS weight_kg,
    CASE WHEN btrim(r.raw_record ->> 'Duration(s)') ~ '^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$' THEN btrim(r.raw_record ->> 'Duration(s)')::numeric END AS duration_s,
    CASE WHEN btrim(r.raw_record ->> 'Distance(m)') ~ '^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$' THEN btrim(r.raw_record ->> 'Distance(m)')::numeric END AS distance_m,
    CASE WHEN btrim(r.raw_record ->> 'Incline')     ~ '^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$' THEN btrim(r.raw_record ->> 'Incline')::numeric END     AS incline,
    CASE WHEN btrim(r.raw_record ->> 'Resistance')  ~ '^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$' THEN btrim(r.raw_record ->> 'Resistance')::numeric END  AS resistance,
    CASE WHEN btrim(r.raw_record ->> 'multiplier')  ~ '^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$' THEN btrim(r.raw_record ->> 'multiplier')::numeric END  AS multiplier
  FROM public.workout_import_rows r
  WHERE r.source = 'WorkoutExport.csv'
),
dated AS (
  SELECT raw.*,
    CASE WHEN date_raw ~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})$'
         THEN regexp_replace(date_raw, '\s*([+-]\d{2}):?(\d{2})$', '\1:\2')::timestamptz END AS started_at,
    substring(date_raw FROM '(Z|[+-]\d{2}:?\d{2})$') AS source_offset,
    warmup_txt IN ('1', 'true', 'yes', 'y') AS is_warmup
  FROM raw
  WHERE exercise <> '' AND date_raw <> ''
),
classified AS (
  SELECT d.*,
    CASE
      WHEN exercise ~* '\mswim' THEN 'Swimming'
      WHEN exercise ~* '\msauna\M' THEN 'Sauna'
      WHEN exercise ~* '\msteam\M' THEN 'Steam'
      WHEN exercise ~* '\mgolf\M|driving range|\mputting\M' THEN 'Golf'
      WHEN exercise ~* '\mcycl|\mbik(e|ing)\M|\mspin(ning)?\M|peloton' THEN 'Cycling'
      WHEN exercise ~* '\mrun(ning)?\M|\mjog' THEN 'Running'
      WHEN exercise ~* 'stretch|mobility|\myoga\M|foam roll|\mcars\M' THEN 'Mobility'
      WHEN exercise ~* 'treadmill|elliptical|rower|rowing|stair|walk' THEN 'Unclassified'
      WHEN coalesce(reps, 0) > 0 OR coalesce(weight_kg, 0) > 0 THEN 'Strength'
      ELSE 'Unclassified'
    END AS category,
    -- same strings as classify.ts (`rule:${re.source}`)
    CASE
      WHEN exercise ~* '\mswim' THEN 'rule:\bswim'
      WHEN exercise ~* '\msauna\M' THEN 'rule:\bsauna\b'
      WHEN exercise ~* '\msteam\M' THEN 'rule:\bsteam\b'
      WHEN exercise ~* '\mgolf\M|driving range|\mputting\M' THEN 'rule:\bgolf\b|driving range|\bputting\b'
      WHEN exercise ~* '\mcycl|\mbik(e|ing)\M|\mspin(ning)?\M|peloton' THEN 'rule:\bcycl|\bbik(e|ing)\b|\bspin(ning)?\b|peloton'
      WHEN exercise ~* '\mrun(ning)?\M|\mjog' THEN 'rule:\brun(ning)?\b|\bjog'
      WHEN exercise ~* 'stretch|mobility|\myoga\M|foam roll|\mcars\M' THEN 'rule:stretch|mobility|\byoga\b|foam roll|\bcars\b'
      WHEN exercise ~* 'treadmill|elliptical|rower|rowing|stair|walk' THEN 'ambiguous_cardio'
      WHEN coalesce(reps, 0) > 0 OR coalesce(weight_kg, 0) > 0 THEN 'has_reps_or_weight'
      ELSE 'no_signal'
    END AS classification_reason
  FROM dated d
  WHERE started_at IS NOT NULL
),
keyed AS (
  SELECT c.*,
    c.user_id::text || '|' || c.source || '|' || c.date_raw AS visit_key,
    c.user_id::text || '|' || c.source || '|' || c.date_raw || '|' || c.category AS act_key
  FROM classified c
),
positioned AS (
  SELECT k.*,
    (row_number() OVER w - 1)::int AS position,
    lag(k.exercise) OVER w IS DISTINCT FROM k.exercise AS block_start
  FROM keyed k
  WINDOW w AS (PARTITION BY k.act_key ORDER BY k.row_number)
)
SELECT p.*,
  max(CASE WHEN p.block_start THEN p.position END)
    OVER (PARTITION BY p.act_key ORDER BY p.row_number ROWS UNBOUNDED PRECEDING) AS block_pos
FROM positioned p;

INSERT INTO public.activities (id, user_id, category, title, started_at, duration_seconds, completed, notes, metrics)
SELECT
  extensions.uuid_generate_v5('6f1d7a52-3c1e-4c7b-9a54-2a0f5b1d9e01'::uuid, 'activity|' || act_key),
  user_id,
  category,
  CASE WHEN category = 'Unclassified' THEN 'Imported activity' ELSE category || ' (imported)' END,
  min(started_at),
  NULL,
  true,
  '',  -- notes: NOT NULL DEFAULT '' in production
  jsonb_build_object(
    'schema_version', 1,
    'source', 'import',
    'import_source', min(source),
    'source_date', min(date_raw),
    'source_offset', min(source_offset),
    'activity_group', extensions.uuid_generate_v5('6f1d7a52-3c1e-4c7b-9a54-2a0f5b1d9e01'::uuid, 'visit|' || min(visit_key)),
    'classification_reason', (array_agg(classification_reason ORDER BY row_number))[1],
    'source_row_numbers', jsonb_agg(row_number ORDER BY row_number)
  )
FROM _whq_norm
GROUP BY user_id, act_key, category
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.activity_sets (id, user_id, activity_id, exercise, position, reps, weight_kg, duration_seconds, distance_m, notes, metrics)
SELECT
  extensions.uuid_generate_v5('6f1d7a52-3c1e-4c7b-9a54-2a0f5b1d9e01'::uuid, 'set|' || user_id::text || '|' || source || '|' || row_number),
  user_id,
  extensions.uuid_generate_v5('6f1d7a52-3c1e-4c7b-9a54-2a0f5b1d9e01'::uuid, 'activity|' || act_key),
  exercise,
  position,
  nullif(reps, 0),
  nullif(weight_kg, 0),
  nullif(duration_s, 0),
  nullif(distance_m, 0),
  coalesce(note, ''),
  jsonb_build_object(
    'block_id', extensions.uuid_generate_v5('6f1d7a52-3c1e-4c7b-9a54-2a0f5b1d9e01'::uuid, 'block|' || act_key || '|' || block_pos || '|' || exercise),
    'block_kind', CASE
      WHEN coalesce(weight_kg, 0) > 0 THEN 'weighted'
      WHEN coalesce(reps, 0) > 0 THEN 'bodyweight'
      WHEN coalesce(distance_m, 0) > 0 THEN 'interval'
      WHEN coalesce(duration_s, 0) > 0 THEN 'timed'
      ELSE 'weighted' END,
    'block_meta', '{}'::jsonb,
    'set_type', CASE WHEN is_warmup THEN 'warmup' ELSE 'working' END,
    'is_warmup', is_warmup,
    'completed_at', to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'source', jsonb_build_object(
      'source', source,
      'row_number', row_number,
      'index', source_index,
      'raw_date', date_raw,
      'incline', incline,
      'resistance', resistance,
      'multiplier', multiplier,
      'is_warmup_raw', warmup_raw
    )
  )
FROM _whq_norm
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- Reconciliation report (read-only). "ok" = expected matches actual.
WITH raw AS (
  SELECT r.user_id, r.row_number, btrim(r.raw_record ->> 'Date') AS date_raw,
         lower(btrim(r.raw_record ->> 'isWarmup')) IN ('1', 'true', 'yes', 'y') AS is_warmup
  FROM public.workout_import_rows r WHERE r.source = 'WorkoutExport.csv'
),
sets AS (
  SELECT s.user_id, s.activity_id, (s.metrics -> 'source' ->> 'row_number')::int AS row_number, s.metrics
  FROM public.activity_sets s WHERE s.metrics -> 'source' ->> 'source' = 'WorkoutExport.csv'
),
acts AS (
  SELECT a.* FROM public.activities a WHERE a.metrics ->> 'import_source' = 'WorkoutExport.csv'
),
per_user AS (
  SELECT u.user_id,
    (SELECT count(*) FROM raw WHERE raw.user_id = u.user_id) AS raw_rows,
    (SELECT count(DISTINCT date_raw) FROM raw WHERE raw.user_id = u.user_id) AS raw_timestamps,
    (SELECT count(*) FROM raw WHERE raw.user_id = u.user_id AND raw.is_warmup) AS raw_warmups,
    (SELECT count(*) FROM sets WHERE sets.user_id = u.user_id) AS sets,
    (SELECT count(*) FROM sets WHERE sets.user_id = u.user_id AND (metrics ->> 'is_warmup')::boolean) AS warmup_sets,
    (SELECT count(*) FROM raw LEFT JOIN sets ON sets.user_id = raw.user_id AND sets.row_number = raw.row_number
       WHERE raw.user_id = u.user_id AND sets.row_number IS NULL) AS raw_rows_without_set,
    (SELECT count(*) FROM sets LEFT JOIN acts ON acts.id = sets.activity_id AND acts.user_id = sets.user_id
       WHERE sets.user_id = u.user_id AND acts.id IS NULL) AS orphan_sets,
    (SELECT count(*) FROM acts WHERE acts.user_id = u.user_id) AS activities,
    (SELECT count(DISTINCT metrics ->> 'activity_group') FROM acts WHERE acts.user_id = u.user_id) AS visits,
    (SELECT string_agg(category || ' ' || n, ', ' ORDER BY category) FROM (
       SELECT category, count(*) AS n FROM acts WHERE acts.user_id = u.user_id GROUP BY category) c) AS activities_by_category
  FROM (SELECT DISTINCT user_id FROM raw) u
)
SELECT user_id, raw_rows, raw_timestamps, sets, raw_rows_without_set, orphan_sets,
       raw_warmups, warmup_sets, activities, visits, activities_by_category,
       (sets = raw_rows AND raw_rows_without_set = 0 AND orphan_sets = 0
        AND warmup_sets = raw_warmups AND visits = raw_timestamps) AS ok
FROM per_user;
