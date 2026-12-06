# External AI integration (ChatGPT and others)

The app exposes a scoped REST API at `/api/v1` (spec: `/openapi.yaml`). An API alone does not connect ChatGPT. The supported paths are:

## 1. Custom GPT with Actions (works today, once deployed and migrated)
1. Apply the foundation migration and set `SUPABASE_SECRET_KEY` in Vercel. This is a server-only, sensitive Production variable.
2. In the app: Settings → External AI access → create a credential with only the scopes the assistant needs, for example `activities:read analytics:read recovery:read plans:read plans:write`. Copy the `whq_…` key; it is shown once.
3. In ChatGPT: create a GPT → Configure → Actions → Import from URL `https://workout-hq-murex.vercel.app/openapi.yaml`. Set Authentication to API Key, Auth Type Bearer, and paste the key.
4. Test: "Summarise my last 7 days" → `getSummary`. "Plan tomorrow's swim: 10×100 free on 1:30" → `createPlannedWorkout`. The workout then appears on Today with a Start button.

### Logging a workout in plain language
Give the credential the `activities:write` scope and re-import the schema so the GPT sees `logWorkoutFromText`. Suggested GPT instructions:

> When the user describes a workout they already did, call `logWorkoutFromText` with their text **verbatim** (keep the line breaks; don't reformat or convert units). If unsure, call it first with `dry_run: true` and confirm. Then read back `summary`. If `unparsed` is not empty, ask what those lines meant. If `new_exercises` is not empty, mention that these names are new. Retrying the same text for the same day is safe: the response says `replay: true` and nothing is duplicated.

Example input: `today / stairstepper 10 min 467 steps / Bench press - 3x10 @ 135 / foam roller circuit - back, glutes, hamstrings, quads, calfs / leg press machine 1 set at 270 25 reps`. It saves Strength (Stair Stepper 10 min, Barbell Bench Press 3×10 @ 135 lb, Machine Leg Press 1×25 @ 270 lb) plus Mobility (five foam-roll areas), counted as one session. The parser is deterministic and needs no AI key (`src/lib/nl/parse-workout.ts`); the app's Today → "Log from text" screen uses the same parser and endpoint.

## 2. MCP server (future)
A thin MCP server can wrap the same endpoints for ChatGPT connectors or Claude. It would reuse the same scoped credentials.

## Security model
- Credentials look like `whq_` followed by 32 random bytes. Only the SHA-256 hash is stored. They are scoped, revocable and may expire. `last_used_at` is tracked.
- The server resolves credential → `user_id`, and **every query filters by that user**. The privileged Supabase key never leaves the server and is never given to an assistant.
- Rate limit: 120 requests per minute per credential, per server instance. This is best-effort: Vercel can run several instances, and a global limit would need a shared store.
- Writes accept `Idempotency-Key`. A replay returns the original response; reusing a key with a different body returns 409. `POST /activities` with a client `id` is also idempotent.
- Every credential call writes an `audit_events` row (action, path, status, IP). The owner can read the audit log; nobody else can.
- Errors look like `{error: {code, message, details?}}`, with codes `unauthenticated`, `invalid_token`, `insufficient_scope`, `validation_failed` (422), `not_found`, `rate_limited` (429), `not_migrated` (501) and `integration_unavailable` (503).
- The signed-in browser session can also call the API. That path uses an RLS-enforced client with all scopes.

## Scopes
`activities:read`, `activities:write`, `analytics:read`, `recovery:read`, `recovery:write`, `plans:read`, `plans:write`, `imports:write`.
