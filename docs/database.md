# Database

Supabase project `erhsmgnajzogbgxmwyza` (us-east-1). Production holds the owner's account. **Never reset it.**

## Verified production schema (2026-12-06)

This was checked through the PostgREST API with the publishable key. Column existence was confirmed by probing. Constraint and policy details were not visible from there and should be confirmed in the SQL editor.

| Table | Columns confirmed | Notes |
|---|---|---|
| `workout_sessions` | id, user_id, date, title, category, minutes, yards, notes, completed | Legacy prototype table. The app shows it read-only, with delete, under History → "Prototype log". |
| `recovery_checkins` | id, user_id, date, energy, soreness, hips, back, shoulders | 1–5 scale. The prototype upserts on `(user_id, date)`, so a unique constraint exists. |
| `activities` | id, user_id, category, title, started_at, duration_seconds, completed, metrics (jsonb), notes | Categories: Strength…Steam, Unclassified. |
| `activity_sets` | id, user_id, activity_id, exercise, position, reps, weight_kg, duration_seconds, distance_m, metrics (jsonb), notes | Composite FK (activity_id, user_id) → activities. |
| `workout_import_rows` | user_id, source, row_number, raw_record (jsonb) | PK (user_id, source, row_number). |

None of these tables has `created_at`. The `anon` role has no grants: anonymous requests get `42501`. Row counts on 2026-12-06, per the owner's progress update: 0 in every table.

**The application works on this schema as-is.** Features that need the foundation migration detect it at runtime (`hasFoundationMigration()`) and show a notice instead of failing.

## Migrations

| File | Status | Contents |
|---|---|---|
| `20261206041540_workout_hq_initial.sql` | Applied in production before this repo existed; recorded verbatim. | `workout_sessions`, `recovery_checkins`, RLS. |
| `20261206124207_activity_foundation.sql` | Applied in production before this repo existed; recorded verbatim. | `activities`, `activity_sets`, `workout_import_rows`, RLS. **`notes` is `NOT NULL DEFAULT ''`** on activities and sets: write `""`, never null. |
| `20261206150000_foundation_additive.sql` | **Applied to production 2026-12-06** and recorded in `supabase_migrations.schema_migrations`. | Adds `created_at`, `updated_at`, `source` and `external_id` columns plus indexes on the existing tables, and the sleep, stress and notes fields on `recovery_checkins`. Creates `profiles`, `exercises`, `exercise_aliases`, `workout_templates`, `training_plans`, `planned_workouts`, `import_batches`, `api_credentials`, `audit_events` and `api_idempotency_keys`, with RLS and owner policies. Links `workout_import_rows.import_batch_id`. |
| `20261206170000_integrations.sql` | **Applied to production 2026-12-06** and recorded. | `integration_connections` (owner can read), `integration_tokens` (RLS on, **no policies**: service role only; values AES-GCM encrypted by the app), `integration_events` (owner can read), and an index on `activities.metrics->strava->>id`. |
| `20261206180000_yearly_totals.sql` | **Applied to production 2026-12-06** and recorded. | `yearly_totals` (user, year, category, distance_m, duration_seconds, sessions, source, raw): yearly summaries for years without session records. Owner CRUD under RLS; anon has no access. |
| `20261206190000_golf_courses.sql` | **Applied to production 2026-12-06** and recorded. | `golf_courses` (user, name, country, region, aliases, notes): courses the owner has played, for the Golf tab. Rounds stay in `activities` and match a course by normalized name or alias. Owner CRUD under RLS; anon has no access. |

The migration is additive and idempotent: there are no drops, renames or data rewrites.

Tables from the handoff that were deliberately not created yet:
- `user_preferences`: preferences live in `profiles`, and currently in auth `user_metadata.whq_prefs`.
- `workout_template_exercises` and `workout_template_sets`: template structure is validated JSONB (`templateStructureSchema`), because templates are always read and written whole.
- `activity_groups`: visits are grouped by `metrics.activity_group` (a uuid) on each activity.
- `integration_connections`: deferred until Apple Health or other integrations exist.

### Applying migrations (owner)
1. Back up first: Supabase Dashboard → Database → Backups (or `pg_dump` to a private location, **never** the repo).
2. Reconcile: in the SQL editor, run `select * from supabase_migrations.schema_migrations;` and compare it with the files here. Add any migration that was applied outside this repo as a file first, so history matches.
3. Preferably apply to a dev project first, then run `supabase/tests/rls_isolation.sql` against it.
4. Apply with `supabase link --project-ref erhsmgnajzogbgxmwyza && supabase db push`, or paste the file into the SQL editor. It runs in one transaction.
5. Confirm: Settings → Account in the app shows "Database migration: applied".

## activities.metrics

Validated per category in `src/lib/validation/schemas.ts` (`metricsByCategory`). App-written activities also carry `schema_version`, `source` (`app`, `api` or `import`), `live_status`, `paused_seconds`, `ended_at` and `planned_workout_id`.

| Category | Keys |
|---|---|
| Swimming | pool_length, pool_unit (yd/m), total_distance_m (derived), moving_time_s, avg_hr, max_hr |
| Cycling | environment, distance_m, avg_speed_mps, max_speed_mps, elevation_gain_m, avg_power_w, max_power_w, avg_cadence_rpm, avg_hr, max_hr |
| Running | environment (outdoor/treadmill/track/trail), distance_m, elevation_gain_m, avg_cadence_spm, avg_hr, max_hr |
| Mobility | context (standalone/pre_workout/post_workout), pre_stiffness, post_stiffness (1–5) |
| Golf | session_type (round/range/practice), course, holes (9/18), score, par, transport, distance_walked_m, fairways_hit, fairways_possible, greens_in_regulation, putts, balls_hit |
| Sauna / Steam | temperature_c, humidity_pct, rounds, timing (before/after workout, standalone), hydration_ml, feel_before, feel_after (1–5) |
| Imported | import_source, source_date (raw string), source_offset, activity_group, classification_reason, source_row_numbers |

## activity_sets.metrics

`block_id`, `block_kind` (weighted · bodyweight · assisted · timed · swim · mobility · interval · round), `block_meta` (swim: phase, stroke, swim_kind, reps, distance_display, pool_unit, interval_s; mobility: area; strength: muscles, equipment, unilateral), `block_notes`, `superset_group`, `set_type` (warmup/working/drop/failure), `is_warmup`, `rpe`, `side`, `completed_at`. Imported sets also carry `source` with row_number, index, raw_date, incline, resistance, multiplier and is_warmup_raw.

A swim segment such as "4 × 100 free on 1:30" is stored as one block with 4 rows, one per repetition. Each row holds the distance in meters and its actual time.

## Legacy `workout_sessions`
The table is preserved. Migrating its rows into `activities` is an owner decision, listed in STATUS. The mapping would be: category, then minutes → duration_seconds and yards → metrics.total_distance_m, converted from yards for Swim.
