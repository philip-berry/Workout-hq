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

## TrainingPeaks "Other" workouts = golf (done 2026-12-06: 2021–2025)
Source: the TrainingPeaks **workout summary** export (`WorkoutExport-…zip` → `workouts.csv`, one per year). The owner logged golf as WorkoutType "Other". The "workout files" export leaves these out because they have no device file.

`src/lib/import/trainingpeaks.ts` maps each "Other" row to a Golf activity:
- The kind of session comes from the title: "range" means a range session, under 1.5 h means practice, anything else is a round.
- The course name also comes from the title, as does a score when a realistic number (60–130) appears in it.
- "walk" in the title records walking.
- Distance walked comes from the watch, where it recorded one; average heart rate is kept in `metrics.imported`.
- A title that is clearly something else (e.g. "Kayaking") becomes an Unclassified activity instead.

The export has no time of day. Sessions start at 12:00 local, and a second session on the same day starts when the previous one ends.

To run it: `npx jiti scripts/tp-other-import-sql.ts <user_id> America/New_York <out.sql> <workouts.csv>…`

Rows use `source = 'trainingpeaks'` and `external_id` = "tp-other|date|n". Raw rows go to `workout_import_rows` (`trainingpeaks_csv`).

Result on production:
- 66 golf sessions (61 rounds, 2 range, 1 practice…), about 244 h, plus 1 kayak.
- Re-running inserts nothing.


## TrainingPeaks other workouts (done 2026-12-06: 2021–2025)
`mapTpWorkouts` handles the non-"Other" rows from the same exports:
- Run, Bike and Swim map to Running, Cycling and Swimming, with distance, cadence, speed, power and heart rate where recorded.
- "Strength" rows are reclassified from their free-text titles (`classifyTpStrength`):
  - yoga, stretching and foam rolling → Mobility;
  - sauna-only → Sauna;
  - paddling, basketball, yard work, walks and stair stepper → Unclassified;
  - everything else → Strength;
  - "… / sauna" on a gym row adds a note "Included sauna".

A row is skipped when the same local day already has that category from another source (for Sauna, Sauna or Steam). Gym-type rows join that day's existing visit, or share a TrainingPeaks visit key; runs and rides are their own visits.

To run it: `npx jiti scripts/tp-workouts-import-sql.ts <user_id> America/New_York <out.sql> <workouts.csv>…`

Rows use `source = 'trainingpeaks'` and `external_id` = "tp|date|n". Raw rows go to `workout_import_rows` (`trainingpeaks_workouts`).

Result on production:
- 367 activities added (2021: 205, filling Jan–Nov; 2022: 52; 2023: 36; 2024: 62; 2025: 12).
- Re-running inserts nothing.
- History is now continuous from 2017.

## Golf scorecards and calendar golf (done 2026-12-06: 2023–2026)
Source: screenshots of the owner's golf app round list (course, score, over/under par) and calendar entries.
There was no file export, so the SQL was written by hand and kept in the scratchpad, outside the repository.
- **Rounds already in the app** (TrainingPeaks golf on the same date) were enriched, not duplicated:
  - `course`, `score`, `par` (score minus over-par) and `holes` were set, and the title became `Golf · <course>`;
  - recorded durations and distances were kept.
- **Two 9-hole cards on one day:**
  - matched to two existing TrainingPeaks sessions → each nine is stored as `holes: 9`;
  - matched to a single session → stored as one 18-hole round, with the nines listed in the notes.
- **Partial rounds** (fewer than 9 or 18 holes) get no `score`; the card goes in the notes, so averages are not skewed.
- **Older TrainingPeaks rounds** with an unambiguous short course name now use the full course name.
- **Rounds missing from the app** were inserted with source `golf_app` (external_id `golf-app|<date>`). Calendar golf with no matching round was inserted with source `calendar` (external_id `calendar|<date>`).
  - Rounds are 4 h and ranges 1 h, unless the owner said otherwise.
  - Start is noon local, or the calendar time.
  - A row is skipped when that date already has golf from another source.
- Re-running inserts nothing, and the updates are no-ops.
