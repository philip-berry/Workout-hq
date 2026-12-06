# Strava and Apple Health sync

Workout HQ pulls activities from Strava. Apple Health reaches the app **through Strava**: an iPhone web app cannot read HealthKit.

```
Apple Watch / Health ──(Strava app: Health import)──▶ Strava ──(webhook + API)──▶ Workout HQ
Garmin, Wahoo, Zwift … ───────────────────────────────▶ Strava
```

## One-time setup (owner)
1. Go to https://www.strava.com/settings/api and create an API application.
   - Website: `https://workout-hq-murex.vercel.app`
   - **Authorization Callback Domain:** `workout-hq-murex.vercel.app` (domain only, no `https://`)
2. In Vercel → Project → Settings → Environment Variables (Production, mark them Sensitive):
   - `STRAVA_CLIENT_ID`: the Client ID
   - `STRAVA_CLIENT_SECRET`: the Client Secret
   - `STRAVA_WEBHOOK_VERIFY_TOKEN`: any long random string, e.g. `openssl rand -hex 24`
   Then redeploy.
3. In the app: Settings → Connected apps → **Connect with Strava** → Authorize. The app then:
   - syncs the last 30 days, and
   - turns on **automatic updates** (registers the Strava webhook for `/api/integrations/strava/webhook`).
4. Optional: **Import full history** walks back through all of your Strava activities, 200 per request.
5. For Apple Health: in the Strava iPhone app, go to Settings → Applications, Services and Devices → Health, and enable workout import (and export, if wanted).

## How updates flow
- **Webhook (primary).** Strava posts an event within seconds of an activity being created, edited or deleted. The app answers 200 at once and processes the event afterwards.
- **Safety net.** When the app opens and the last sync is more than 3 hours old, it quietly syncs recent activities (with a 2-day overlap).
- **Manual.** Settings → Sync now.

## Mapping
| Strava `sport_type` | Category | Metrics (canonical units) |
|---|---|---|
| Run, TrailRun, VirtualRun | Running | distance_m, elevation_gain_m, avg_cadence_spm (Strava cadence × 2), avg_hr and max_hr, environment |
| Ride, VirtualRide, EBikeRide, GravelRide, MountainBikeRide, … | Cycling | distance_m, avg_speed_mps and max_speed_mps, elevation, power, cadence, HR, indoor/outdoor |
| Swim | Swimming | total_distance_m, moving_time_s, HR |
| WeightTraining, Crossfit, HIIT | Strength | (no sets; duration only) |
| Yoga, Pilates | Mobility | — |
| Golf | Golf | — |
| anything else (Walk, Hike, …) | Unclassified | — |

- `duration_seconds` is Strava's elapsed time. Zeros from Strava mean "not measured" and are stored as absent, never as 0.
- Strava details are kept in `metrics.strava` (`id`, `sport_type`, `name`, `device`).
- New activities get `source = 'strava'`, `external_id = <strava id>`, and a deterministic id (`uuidv5("strava|user|id")`), so re-syncing is idempotent.

## No duplicates
Before inserting, the app looks for an existing activity in the **same category starting within 15 minutes**: a session logged live in Workout HQ, or one from the historical import. If one exists, it is **enriched, not duplicated**: only empty fields are filled (duration, distance, HR…), and `metrics.strava` links it. What you entered always wins.

## Deletes and revocation
- Deleted on Strava → the activity is **kept** and marked `metrics.strava.deleted_at` (the app never deletes data because of an external event).
- Revoked access in Strava, or Disconnect in Settings → tokens are deleted and the connection is marked revoked. Synced activities stay.

## Security
- Tokens are stored AES-256-GCM-encrypted (key derived from `INTEGRATION_TOKEN_KEY`, or else `STRAVA_CLIENT_SECRET`) in `integration_tokens`. That table has RLS enabled and **no policies**, so the browser can never read it; only the server (service role) can.
- OAuth uses a random `state` in an httpOnly cookie. POST endpoints reject cross-site origins.
- Strava does not sign webhook events, so an event is treated only as a hint:
  - it must name a connected athlete and the stored subscription id;
  - data is always re-fetched from Strava with that athlete's token;
  - a delete is accepted only if Strava returns 404 for the activity;
  - a deauthorization is accepted only if the token has really stopped working.
- Events are logged in `integration_events` (the owner can read them).

## Limits
- Strava's API allows 100 requests per 15 minutes and 1,000 per day per app. A full-history import of a few thousand activities fits comfortably.
- Sleep, HRV and resting heart rate are not in Strava, so they don't sync. They would need a native iOS app or a Health export automation posting to `/api/v1/recovery`.
