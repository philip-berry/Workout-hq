# Workout HQ

A personal, mobile-first training, performance and recovery app. It is an installable iPhone PWA built with Next.js, Supabase and Vercel.

- **Train:** live workouts for strength, swimming (structured interval sets), cycling, running, mobility, golf, sauna and steam
- **Today:** plan, quick start, weekly totals, streak, check-in prompt
- **History:** feed, calendar, filters, exercise search, edit, delete, repeat
- **Analytics:** consistency, distribution, strength volume and e1RM progression, swim, run and ride distance, recovery minutes, golf scores
- **Recovery:** daily check-in, trends, transparent readiness estimate, sauna, steam and mobility history
- **Offline-first:** an in-progress workout lives on the device and syncs when online
- **API for AI assistants:** scoped, revocable credentials ([docs/integration.md](docs/integration.md), [openapi.yaml](public/openapi.yaml))

## Quick start
```bash
cp .env.example .env.local   # fill in the publishable key
npm install
npm run dev                  # http://localhost:3000
```

## Scripts
| | |
|---|---|
| `npm run check` | typecheck + lint + unit tests |
| `npm run build` | production build |
| `npm run test:e2e` | Playwright on an iPhone viewport against a local mock Supabase |
| `npm run import:check -- file.csv` | offline dry run of a history CSV |

## Docs
[Status](docs/STATUS.md) · [Database](docs/database.md) · [Import](docs/import.md) · [Integration](docs/integration.md) · [Deployment](docs/deployment.md) · [Agent guide](CLAUDE.md)

## Install on iPhone
Open the production URL in Safari → Share → **Add to Home Screen**.

## Privacy
Personal workout data stays in Supabase, protected by row-level security. CSV exports, health data and secrets are never committed (`.gitignore` and CI checks). This app is not HIPAA compliant.
