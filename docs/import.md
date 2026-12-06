# Historical data import

Source: the owner's CSV, about 1 MB. It reportedly has about 11,489 rows and 998 distinct timestamps; **these counts are verified at import time and not assumed.**
Columns: `index, Date, Exercise, Reps, Weight(kg), Duration(s), Distance(m), Incline, Resistance, isWarmup, Note, multiplier`.
**The CSV must never be committed.** `.gitignore` blocks `*.csv` and CI fails if one is tracked.

## Options

### A. In the app (recommended)
Settings → Import workout history:
1. Choose the file. It is parsed **on the device**, and the dry-run report shows row count, distinct timestamps and exercises, warm-ups, date range, errors and warnings, and a normalization preview with the list of unclassified exercises.
2. Set a stable **source label**, for example `strong-export-2026-12`. Duplicate detection uses `(user, source, row_number)`.
3. If dates have no UTC offset, choose the timezone they were recorded in. Otherwise those rows are kept raw-only and not guessed.
4. **Store raw records.** This upserts every row verbatim into `workout_import_rows` with ignore-duplicates, then reconciles the stored count against the file.
5. **Create activities & sets.** This uses deterministic UUID v5 ids and ignore-duplicates, so re-running is safe and never overwrites later edits. It then reports counts present against counts expected.

### B. Local dry run (no network)
```
npm run import:check -- ~/private/history.csv --tz America/New_York --json
```

### C. API (ChatGPT or another authorized client)
`POST /api/v1/imports` with up to 1000 `{row_number, raw_record}` per request. `dry_run` defaults to `true`. Repeat with `batch_id` for later chunks, then check `GET /api/v1/imports/{id}`, which reports `reconciled` once `source_row_count` matches. Requires scope `imports:write` and the foundation migration.

## Rules implemented
- Every original value is preserved: `raw_record` keeps the strings exactly as they appear, and set rows carry incline, resistance, multiplier and the raw date.
- Timestamps keep their source offset (`metrics.source_offset`, `source_date`). Naive dates are never shifted without an explicit timezone.
- Weights stay in kg and distances in meters, as the source already uses those units.
- Warm-up flags map to `set_type: warmup`.
- **Activity duration is left null.** Summed exercise durations are not treated as workout duration.
- Swim distance comes only from explicit `Distance(m)`. Yardage is never inferred.
- Classification is conservative (`src/lib/import/classify.ts`). Anything ambiguous, such as treadmill, rower, plank-only rows or stroke names that collide with machines, becomes **Unclassified** for review. Rows from one timestamp are split into one activity per category and linked by `metrics.activity_group`.
- The `multiplier` value is preserved but **not** applied to volume. Its meaning in the source app should be confirmed (see STATUS).

## Division of work with ChatGPT
ChatGPT analyses the history, reviews the "needs review" exercise list and ambiguous rows, and proposes alias mappings (`exercise_aliases` after the migration). The app stores, validates, normalizes and reconciles.
