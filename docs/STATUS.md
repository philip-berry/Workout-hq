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
| PWA: manifest, icons, apple-touch-icon, standalone, a service worker that caches static assets only, offline page, local data cleared on logout | manifest and sw e2e ✓; **not yet installed on a physical iPhone** |
| Security: RLS migration, cross-user SQL test, security headers, gitleaks and CSV guard in CI | **RLS test not executed** (no dev database) |

## Test results (this commit)
- `npm run typecheck` ✓ · `npm run lint` ✓ (0 problems) · `npm test` ✓ 7 files / 24 tests · `npm run build` ✓ · `npm run test:e2e` ✓ 5/5 (swim locator race fixed)

## Remaining
1. Done: foundation migration applied (2026-12-06).
2. **Deployed 2026-12-06**: production (workout-hq-murex.vercel.app) runs this app from commit `17929e5`. Verified: `/` and `/today` redirect to login, `/login` 200, manifest and service worker 200, `/api/v1/profile` 401. Owner, still to do: connect the repo under Vercel → Settings → Git (pushes do not auto-deploy yet), and add `SUPABASE_SECRET_KEY` (Sensitive) if the external API is wanted.
3. Done: historical import run and reconciled on production (2026-12-06).
4. Verify on a physical iPhone: install, one-handed use, timers after the screen locks, offline in the gym.
5. Test authenticated API paths with a real credential, and run the RLS isolation SQL on a dev database.
6. Add e2e coverage for cycling, running, mobility, golf, steam, edit and repeat, and the import UI.
7. Missing from the handoff, not yet built: training-plan management UI, planned vs completed comparison view, self-service account deletion, exercise alias management UI, custom exercise persistence (custom names already work through history), migration of legacy `workout_sessions`.
8. Future phases: React Native/Expo, Apple Health, native notifications and background timers. **None of these are implemented, and Apple Health sync does not work.**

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
