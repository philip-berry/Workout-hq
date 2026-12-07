# Development status

_Last updated: 2026-12-06 · branch `claude/workout-hq-handoff-l9pawk`_

## Environment findings (verified 2026-12-06)
- **GitHub** `philip-berry/Workout-hq`: the repository was **empty**, with no commits. This branch is its first code. It is public; making it private is recommended (owner action).
- **Vercel** `workout-hq` (ber-tech): one production deployment, `READY`, uploaded from the CLI as a single static `index.html`. There is **no Git connection** and the framework is set to "Other". Env vars could not be listed with the available permissions.
- **Supabase** `erhsmgnajzogbgxmwyza`: the five known tables exist with exactly the documented columns. `anon` has no access. No other handoff tables exist. Details: `docs/database.md`.

## Completed and verified
| Area | Verification |
|---|---|
| Next.js 16 + TS + Tailwind + shadcn/ui app, repo structure, CLAUDE.md, AGENTS.md | `npm run build` ✓ |
| Auth with the existing Supabase project: sign in, sign up, password reset, email confirm route, protected routes (proxy) | e2e redirect test ✓ (against the mock; not yet against production auth) |
| Mobile shell: 5 bottom tabs, profile sheet, safe areas, dark default with optional light theme | iPhone-viewport screenshots ✓ |
| Live workout engine: timestamp timers, pause and resume, rest timer, autosave to device, background sync, idempotent client ids, refresh recovery, offline queue, pending-sync indicator, leave-page guard | e2e: refresh survival ✓, offline → reconnect sync ✓ |
| Strength: library of 46 exercises plus custom, weighted, bodyweight, assisted and timed kinds, warm-up/working/drop/failure sets, previous performance, PR detection, supersets, reorder, notes | e2e ✓; unit tests for volume, e1RM and PRs ✓ |
| Swimming: pool length and unit, phases, N×distance segments, stroke and type, send-off interval, per-rep actual time, pace per 100 | e2e (4×100 yd) ✓; unit ✓ |
| Cycling and running (metrics, splits and intervals), mobility (areas, sides, holds, stiffness before and after), golf (rounds, range, practice, score to par), sauna and steam (dedicated round timer and fields) | type-checked and built; **not yet e2e-tested per category** |
| Log a past session, edit, delete, repeat, save as template (after migration), templates and planned workouts in Train and Today (after migration) | built; repeat and edit reuse the tested draft engine |
| History: feed, calendar, category and date filters, exercise search, detail, prototype `workout_sessions` log | built |
| Analytics: 5 periods, consistency, distribution, strength volume, e1RM and max progression, best lifts, swim, run and ride distance, mobility, sauna and steam minutes, golf | built; summary logic unit-tested |
| Recovery: check-in on the existing table, scale explanations, trends, readiness estimate (labelled as an estimate) | e2e ✓; unit ✓ |
| Units and timezone preferences (auth user_metadata), canonical storage | unit ✓; e2e confirms 225 lb is stored as 102.06 kg |
| Import: in-browser CSV dry run, raw storage, reconciliation, normalization with deterministic ids, CLI dry run, API endpoint | unit tests ✓ |
| Import of the real export (`WorkoutExport.csv`) | **Run on production 2026-12-06**: 11,489 raw rows (rows 1–11,489, 998 timestamps, one owner); 1,686 activities and 11,489 sets, 0 missing, 0 orphans, warm-ups 2/2, `ok = true`; re-running both steps inserted nothing; RLS checked on production (another user sees 0, anon denied) |
| Foundation migration | **Applied to production 2026-12-06** after a full dry run on the exact production schema |
| Fix: workout saves wrote `notes: null` into NOT NULL columns | fixed in app sync, API and import; e2e mock now enforces the constraint |
| `/api/v1`: 15 endpoints, scoped bearer credentials, rate limit, idempotency, audit log, Zod validation, OpenAPI spec | **verified on production 2026-12-06** with a temporary read-only credential: profile, activities, analytics summary, personal records, exercises, recovery, planned workouts all 200 on real data; missing scope 403; invalid and revoked tokens 401; every call audit-logged. Credential revoked afterwards. Write endpoints not exercised on production (no test data written) |
| Muscle recovery (2026-12-06): exercise→muscle map covering all 315 production exercise names (stretches intentionally map to none), decay model (τ 30 h, warm-ups 30%, cardio by duration), original front/back SVG body map with Recovery / Last-7-days views, per-muscle table, days since last workout, fresh groups; daily card on Today | unit ✓ (8); e2e ✓; screenshots checked |
| History overview (default History view): sessions and hours by year, selected year by month, YTD vs last year, active days, per week, 12-month calendar heatmap, category mix | unit ✓ (5); e2e ✓. **Hours are estimates**: no imported session has a recorded duration, so time = timed sets + 2 min per set, capped at 3 h, and is labelled as such |
| Analytics additions: when you train (weekday), muscle balance (working sets per muscle), most-trained exercises | built; screenshot checked |
| Strava sync: OAuth connect, encrypted token storage, recent sync, full-history backfill, webhook (create/update/delete/deauth, verified against Strava before acting), open-app safety-net sync, dedupe and enrich against imported or live-logged sessions, disconnect | unit ✓ (6, mapping and dedupe); e2e ✓ (handshake refused without config, auth required, Settings degrades without the migration). Migration `20261206170000_integrations` **applied to production 2026-12-06** (tokens table: RLS on, 0 policies, not readable by authenticated or anon). **Not yet exercised against the real Strava API**: needs the owner's Strava app and env vars (`docs/strava.md`) |
| Log from text (2026-12-06): deterministic plain-language parser (dates, sets×reps @ weight incl. lists, weight×reps, "1 set at 270 25 reps", durations, distances, steps/level/HR/temp, comma lists like "foam roller circuit – back, glutes"), names matched to the user's own exercise history; `/log` screen with live preview (Today and Train link to it); `POST /api/v1/activities/from-text` (dry run, deterministic ids so retries never duplicate) for ChatGPT | unit ✓ (14, incl. the owner's example resolving to their real exercise names); e2e ✓ (preview, save, idempotent re-save). **Not yet exercised on production** (no test data written) |
| Pre-2021 history (2026-12-06): Garmin FIT exports 2017–2020 decoded (`scripts/fit-sessions.py`) and imported as 1,047 activities in 823 visits (source `garmin`, raw summaries in `workout_import_rows`); `Sports.xlsx` yearly totals 2013–2019 in the new `yearly_totals` table, shown in History as a "Yearly log" table and dashed bars on hours by year (`docs/garmin-import.md`) | unit ✓ (7); e2e ✓ (yearly log); production: per-year counts, distances and hours equal the file sums, re-runs insert nothing, the migration has RLS with 4 owner policies and no anon access. Garmin strength files have no sets, so they add time and sessions but no volume or muscle load |
| Fix (2026-12-06): paged reads sorted only by `started_at`/`position` (or not at all) could skip or repeat rows when values tie: 1,227 activities share a start time (one imported visit = several activities), and thousands of sets share a position. Every paged query now has an `id` tiebreaker (History, analytics, set timings, export, `/api/v1`) | production SQL: the old paging returned 2,732 distinct of 2,733 activities, the new paging returns all 2,733 |
| Sauna/steam history (2026-12-06): sauna-app export (323) + CSV log (48, 1 overlap) imported as 370 Sauna/Steam activities, Jan 2023 – Dec 2026, joined to same-visit workouts (`docs/garmin-import.md`) | unit ✓ (3); production: 186 sauna + 184 steam, re-run inserts nothing |
| Golf from TrainingPeaks (2026-12-06): workout-summary exports 2021–2025, WorkoutType "Other" → 66 Golf sessions (course, range/practice, score and walking read from titles; distance walked where recorded) + 1 kayak as Unclassified (`docs/garmin-import.md`). | unit ✓ (2); production: 67 rows, re-run inserts nothing |
| TrainingPeaks other workouts (2026-12-06): runs, rides, swims and "Strength" rows from the 2021–2025 exports (titles reclassified to Strength / Mobility / Sauna / misc), skipping any day+category already present → 367 activities, filling Jan–Nov 2021 | unit ✓ (2); production: re-run inserts nothing; activities by year 2017–2026 all non-empty |
| Golf scorecards + calendar golf (2026-12-06): golf app scores added to 22 existing 2023–2025 rounds (course, score, par, holes); 6 missing rounds (Aug 2025 – Oct 2026) and 2 calendar sessions inserted; short course names expanded (`docs/garmin-import.md`). | production: 74 Golf sessions, 29 with a score; re-run inserts nothing |
| Yearly log table covers every year (2026-12-06): spreadsheet totals where they exist (2013–2019), otherwise added up from recorded sessions (2020–2026). Strength column = Strength + Mobility + Sauna + Steam + other cardio (`yearlyLogRows`). | unit ✓ (1); build ✓; e2e ✓ (9) |
| Golf tab (2026-12-06): `/golf` in the bottom nav. Stats (courses, rounds, average of last 10 18-hole rounds, best 18), the owner's Google My Maps map embedded (link saved in preferences; the map must be shared "anyone with the link"), score trend, rounds per year, course list by country/state with rounds played, best score, last played and a Google Maps link per course, add/remove courses, courses seen in rounds but not on the list, recent golf. New table `golf_courses`; 74 courses loaded. | unit ✓ (6); e2e ✓; production: migration applied and recorded, 74 courses, 39 of 45 rounds with a course matched |
| Distances and mobility time (2026-12-07): run/ride/swim distance falls back to the sets when the activity has none (imported Fitbod sets; reps × per-rep distance for 25 m swim lengths), in the yearly log and Analytics; Analytics mobility/sauna/steam weekly minutes use recorded time or 2 min per set (foam rolling, stretches). | unit ✓; build ✓; e2e ✓ |
| PWA: manifest, icons, apple-touch-icon, standalone, a service worker that caches static assets only, offline page, local data cleared on logout | manifest and sw e2e ✓; **not yet installed on a physical iPhone** |
| Security: RLS migration, cross-user SQL test, security headers, gitleaks and CSV guard in CI | **RLS test not executed** (no dev database) |

## Test results (this commit)
- `npm run typecheck` ✓ · `npm run lint` ✓ (0 problems) · `npm test` ✓ 10 files / 43 tests · `npm run build` ✓ · `npm run test:e2e` ✓ 7/7

## Remaining
1. Done: foundation migration applied (2026-12-06).
2. **Deployed 2026-12-06**: production (workout-hq-murex.vercel.app) runs this app from commit `17929e5`. Verified: `/` and `/today` redirect to login, `/login` 200, manifest and service worker 200, `/api/v1/profile` 401. Owner, still to do: connect the repo under Vercel → Settings → Git (pushes do not auto-deploy yet), and add `SUPABASE_SECRET_KEY` (Sensitive) if the external API is wanted.
3. Done: historical import run and reconciled on production (2026-12-06).
4. Verify on a physical iPhone: install, one-handed use, timers after the screen locks, offline in the gym.
5. Test authenticated API paths with a real credential, and run the RLS isolation SQL on a dev database.
6. Add e2e coverage for cycling, running, mobility, golf, steam, edit and repeat, and the import UI.
7. Missing from the handoff, not yet built: training-plan management UI, planned vs completed comparison view, self-service account deletion, exercise alias management UI, custom exercise persistence (custom names already work through history), migration of legacy `workout_sessions`.
8. Future phases: React Native/Expo, native notifications and background timers. Apple Health workouts arrive via Strava (`docs/strava.md`); sleep, HRV and resting HR are not synced.
9. **Owner: create the Strava API app and set `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_WEBHOOK_VERIFY_TOKEN` in Vercel**, then Settings → Connect with Strava.

## Known limitations
- iOS may suspend the PWA. Timers stay correct because they are timestamp-based, but there are no lock-screen or background alerts.
- The rate limit is per server instance.
- With no dev Supabase project, local development and previews would use production, protected by RLS.
- Sync deletes and re-inserts an activity's sets. That is safe because every value is on the device, but it is not atomic.
- Default timezone and units come from the browser until changed in Settings.

## Decisions requiring owner approval
1. ~~Apply the foundation migration~~ (applied 2026-12-06). Production had no backups at that time (all public tables were empty); consider enabling PITR or confirming daily backups now that history is stored.
2. **Create a separate dev Supabase project** for local and preview use? Recommended.
3. **Connect Vercel to GitHub and set `SUPABASE_SECRET_KEY`** (needed only for the external API).
4. **Make the GitHub repository private.**
5. **Migrate legacy `workout_sessions` rows** into `activities`, or keep them as the read-only log?
6. **Meaning of the CSV `multiplier` column.** It is preserved but not applied to volume. In the real export it is 1.0 on 5,802 rows, 2.0 on 4,300, 0.0 on 1,361 and 4.0 on 26. Confirm whether 2.0 means a dumbbell pair or both sides, i.e. whether volume should be weight × reps × multiplier.
7. **Exercise classification.** 37 exercises (638 rows, 401 activities) are Unclassified: Farmer's Walk (210), Stair Stepper (180), Walking - Treadmill (95), Dead Hang (28), yoga and stretch poses, planks, glute bridges, Rowing, Elliptical, Racquetball. Assign categories through aliases after the migration.
