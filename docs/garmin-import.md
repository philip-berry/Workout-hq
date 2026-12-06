# Historical imports: Garmin FIT files and yearly totals

## Garmin FIT exports (done 2026-12-06: 2017–2020)
Source: `WorkoutFileExport-*-YYYY-01-01-YYYY-12-31.zip`, one `.fit.gz` per activity, recorded on a fēnix 3 (no heart rate in these files). The files hold session summaries only: strength workouts have a duration but **no exercises, sets or weights**.

1. Unzip the exports into a folder **outside the repo**.
2. Decode: `python -m venv .venv && .venv/bin/pip install fitdecode`, then `.venv/bin/python -I scripts/fit-sessions.py <folder> <out>/sessions.json`.
3. Generate SQL: `npx jiti scripts/garmin-import-sql.ts <out>/sessions.json <user_id> <out>/sql`.
4. Dry run one chunk (drop its final `commit;`), then run every chunk. Running them again inserts nothing.

Mapping (`src/lib/import/garmin.ts`):
- training → Strength ("Strength training", no sets)
- swimming → Swimming, with the pool length/unit, distance and swim time, plus one summary set
- running → Running (distance, cadence)
- cycling → Cycling (indoor or outdoor)
- golf → Golf (time and distance walked; Garmin scorecards come from a separate export)
- hiking and paddling → Unclassified ("Hike", "Paddle"), since the app has no category for them

Rows are written with `source = 'garmin'` and `external_id` = the Garmin activity id. Their `metrics.garmin` field records the sport, device, calories and the raw row number. Every file's raw summary is kept in `workout_import_rows` (`source = 'garmin_fit'`). Activities that follow each other within 30 minutes share `metrics.activity_group`, so a strength workout followed by an indoor ride counts as one session.

Result on production:
- 1,047 activities (690 strength, 138 swims, 121 runs, 93 rides, 5 others) in 823 visits, plus 138 swim sets.
- Yearly sums match the files exactly.
- Strava sync later merges with these rows (same 15-minute window) rather than duplicating them.

## Yearly totals (`yearly_totals`, done 2026-12-06: 2013–2019)
Source: the owner's `Sports.xlsx` (Sheet1, "Annual Training Numbers"). Each row gives one year's run, bike and swim distance and time, plus strength time and golf time. Rules for reading it:
- Distances are in miles.
- Swim is written "15 (24,750)", meaning swim-miles with yards in brackets; the yards are stored. A bare number is yards.
- Times are h:mm(:ss) or "136:53.20" (hours:minutes.seconds).
- "NA" means not recorded, so no row is stored.

These are summaries: they **never create sessions**. History shows them in a "Yearly log" table. The hours-by-year chart draws a log year as a dashed bar when there are no session records for that year, or when the log total is larger than the recorded total (for example, golf and rides that weren't recorded on the watch). Sheet2, the 2020 goals, is not imported.

## Sauna and steam logs (done 2026-12-06: Jan 2023 – Dec 2026)
Sources:
- the sauna app's export: `Saunalog.txt`, semicolon-separated, one `ID` per session;
- a CSV, `Steam_and_Sauna_Log.csv` ("Sauna Type, Temperature (F), …").

`src/lib/import/sauna.ts` parses both:
- "Sauna"/"Traditional" → Sauna; "Steam Bath" → Steam.
- °F → °C.
- A cold shower/plunge is added as a note.
- `--` heart rate → null.
- A temperature outside the category's range (e.g. 176 °F for steam, above the 70 °C steam limit) is not stored as a measurement. It stays in `metrics.imported.raw`.

To run it: `npx jiti scripts/sauna-import-sql.ts <user_id> America/New_York <out.sql> <log> [<log> …]`.

Logs are read in order. A session of the same type starting within 15 minutes of an earlier one is skipped as a duplicate. Each session joins the visit of the nearest other workout starting within 3 hours (shared `activity_group`), so a sauna after lifting counts as one session.

Rows use `source` = `sauna_app` or `sauna_csv`, and `external_id` = the app ID or "type|local start".

Result on production:
- 370 activities (186 sauna, 184 steam), one duplicate skipped.
- 209 sessions joined a workout visit.
- Re-running inserts nothing.
