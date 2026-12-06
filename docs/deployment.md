# Environments & deployment

| Env | App | Database |
|---|---|---|
| Local | `npm run dev` with `.env.local` (copy `.env.example`) | Production project with the publishable key (RLS-protected), or a dev Supabase project (recommended) |
| E2E tests | `npm run test:e2e` | In-memory mock (`tests/e2e/mock-supabase.mjs`), never production |
| Preview | Vercel preview per PR | Should point at a **dev** Supabase project, so previews never write to production. Owner decision. |
| Production | https://workout-hq-murex.vercel.app (`main`) | `erhsmgnajzogbgxmwyza` |

## Vercel setup (owner actions)
The current production deployment (`dpl_HjrQNaYh98hz13TaAB6HvuYkDS6S`) was uploaded from the CLI: a single static `index.html`, with no Git connection detected and framework "Other".
1. Project → Settings → Git → connect `philip-berry/Workout-hq`, production branch `main`.
2. Settings → Build → Framework Preset: **Next.js** (currently "Other"). Node 22 or later.
3. Settings → Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://erhsmgnajzogbgxmwyza.supabase.co` (Production; use the dev project URL for Preview)
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = the publishable key (`sb_publishable_…`)
   - `SUPABASE_SECRET_KEY`: **Production only, sensitive.** Needed only for `/api/v1` bearer credentials.
4. Deployment Protection: SSO protection currently covers preview URLs, which is fine. The production alias stays public, and the app itself requires login.
5. Supabase → Auth → URL Configuration: Site URL `https://workout-hq-murex.vercel.app`. Add redirect URLs `https://workout-hq-murex.vercel.app/auth/confirm` and `http://localhost:3000/auth/confirm`.

## Release flow
Feature branch → PR (CI: typecheck, lint, unit tests, build, npm audit, Playwright e2e, gitleaks) → Vercel preview → merge to `main` → production.
Database changes go through `supabase/migrations` and follow `docs/database.md`, applied **before** merging code that requires them (the code also feature-detects).
