# Workout HQ — agent guide

Mobile-first personal training app (strength, swimming, cycling, running, mobility, golf, sauna, steam).
Read `docs/STATUS.md` first: it is the source of truth for what is done, what is not, and open owner decisions.

## Stack
Next.js 16 App Router (TypeScript, React 19) · Tailwind 4 · shadcn/ui (base-ui) · Supabase (Postgres, Auth, RLS) · Zod 4 · TanStack Query · Recharts · Lucide · Vitest · Playwright · Vercel.
Next 16 differs from older versions: `middleware` is now `src/proxy.ts`; read `node_modules/next/dist/docs/` before using unfamiliar APIs.

## Layout
- `src/app/(auth)` login, reset · `src/app/(dashboard)` Today, Train, History, Golf, Analytics, Recovery, Settings, `workout` (live screen)
- `src/app/api/v1/*` external API (wrapper: `src/lib/api/handler.ts`) · spec: `public/openapi.yaml`
- `src/lib/workout/` draft model, offline store + sync, mapping draft ⇄ rows, timers
- `src/lib/analytics/` volume/e1RM/PRs, swim, summaries, readiness (pure, unit-tested)
- `src/lib/integrations/` Strava mapping/dedupe (pure) + server client · `src/components/recovery` muscle body map
- `src/lib/golf/` course list ⇄ rounds matching, per-course stats, Google Maps links (pure; Golf tab)
- `src/lib/nl/` plain-language workout parser (pure; `/log` page and `/api/v1/activities/from-text`)
- `src/lib/import/` CSV parse/validate, classify, normalize (pure; also used by `scripts/import-check.ts`); `garmin.ts` FIT session mapping (see `docs/garmin-import.md`)
- `src/lib/validation/schemas.ts` Zod schemas, including per-category `activities.metrics`
- `supabase/migrations/` additive migrations · `supabase/tests/` RLS isolation SQL
- `tests/unit` (Vitest) · `tests/e2e` (Playwright + `mock-supabase.mjs`)

## Conventions
- Canonical storage: kg, meters, seconds, °C. Convert only at display/input (`src/lib/units`).
- Missing data is `null` and renders "—". Never coerce unknown to 0.
- Timers derive from timestamps (`elapsedSeconds`, `restRemaining`); intervals only re-render.
- Client-generated UUIDs for activities and sets, so syncing is idempotent. Sync replaces an activity's sets (delete, then insert).
- Activity-specific fields live in `activities.metrics` (validated by `metricsByCategory`); sets keep block info in `activity_sets.metrics` (`block_id`, `block_kind`, `block_meta`, `set_type`, `completed_at`).
- `Unclassified` is for imports only. Never offer it as a new-workout option.
- Strength volume: working sets only; weighted = reps×kg; bodyweight counts added load only; assisted and timed are excluded.

## Database rules
- NEVER drop, reset, truncate or rewrite production tables. Migrations are additive and idempotent (`IF NOT EXISTS`).
- Every user-owned table: RLS enabled + `user_id = (select auth.uid())` policies.
- Reconcile with production before applying anything (see `docs/database.md`). Do not re-run applied migrations.
- The app must keep working on the pre-migration schema: feature-detect with `hasFoundationMigration()`.

## Security
- Browser uses only the publishable key + user session (RLS). `SUPABASE_SECRET_KEY` is server-only (`src/lib/supabase/admin.ts`, `import "server-only"`), used only by `/api/v1` and `/api/integrations/*` (Strava OAuth, sync, webhook) with an explicit `.eq("user_id", …)` on every query. Strava tokens are AES-GCM encrypted in `integration_tokens` (RLS on, no policies).
- Never commit secrets, `.env*` (except `.env.example`), CSVs, health data or DB exports. CI runs gitleaks and blocks tracked CSVs.
- API credentials: `whq_` tokens, only SHA-256 stored, scoped, revocable; writes support `Idempotency-Key`; integration calls are audit-logged.

## Testing
`npm run check` (typecheck + lint + unit) before every commit; `npm run build`; `npm run test:e2e` for UI flows (uses the local mock Supabase, never production).
Do not create fake workout history in production.

## Deploy
Feature branch → PR → Vercel preview → merge to `main` → production. See `docs/deployment.md`.
Report a feature as done only after it has been implemented and verified, and update `docs/STATUS.md`.
