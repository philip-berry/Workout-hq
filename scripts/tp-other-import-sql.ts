/**
 * TrainingPeaks workout-summary exports → golf (and other "Other") activities, as idempotent SQL.
 *   jiti scripts/tp-other-import-sql.ts <user_id> <time_zone> <out.sql> <workouts.csv> [<workouts.csv> …]
 * Only rows with WorkoutType "Other" are imported (see src/lib/import/trainingpeaks.ts).
 * Raw rows go to workout_import_rows (source "trainingpeaks_csv"). Re-running inserts nothing.
 * The output contains personal data: keep it outside the repository.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { mapTpOther, parseTpWorkouts, type TpRow } from "../src/lib/import/trainingpeaks";
import { uuidv5 } from "../src/lib/import/ids";

/** Local wall-clock date + time in `timeZone` → UTC ISO (DST-aware). Same as zonedIso in src/lib/nl. */
function zonedIso(date: string, time: string, timeZone: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const p = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const asIfUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return new Date(guess - (asIfUtc - guess)).toISOString();
}

const [userId, tz, out, ...files] = process.argv.slice(2);
if (!/^[0-9a-f-]{36}$/.test(userId ?? "") || !tz || !out || !files.length) {
  console.error("usage: tp-other-import-sql.ts <user_id> <time_zone> <out.sql> <workouts.csv> [<workouts.csv> …]");
  process.exit(1);
}
const q = (v: unknown) => (v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`);

async function main() {
  const rows: TpRow[] = [];
  for (const f of files) rows.push(...parseTpWorkouts(readFileSync(f, "utf8")));
  rows.sort((a, b) => a.day.localeCompare(b.day) || a.row - b.row);
  const acts = mapTpOther(rows);
  const stmts = ["begin;"];
  for (const a of acts) {
    const id = await uuidv5(`trainingpeaks|${userId}|${a.external_id}`);
    const [date, time] = a.local_start.split("T");
    const raw = rows.find((r) => `${r.day}` === date && r.row === (a.metrics.imported as { row: number }).row)!;
    stmts.push(
      `insert into public.workout_import_rows (user_id, source, row_number, raw_record) values (${q(userId)}, 'trainingpeaks_csv', ` +
        `${Number(date.replace(/-/g, "")) * 10 + Number(a.external_id.split("|")[2])}, ${q(JSON.stringify({ ...raw.raw, external_id: a.external_id }))}::jsonb) on conflict do nothing;`,
      `insert into public.activities (id, user_id, category, title, started_at, duration_seconds, completed, metrics, notes, source, external_id) values (` +
        `${q(id)}, ${q(userId)}, ${q(a.category)}, ${q(a.title)}, ${q(zonedIso(date, time, tz))}, ${a.duration_seconds ?? "null"}, true, ` +
        `jsonb_strip_nulls(${q(JSON.stringify(a.metrics))}::jsonb), ${q(a.notes)}, 'trainingpeaks', ${q(a.external_id)}) on conflict do nothing;`,
    );
  }
  stmts.push("commit;");
  writeFileSync(out, stmts.join("\n"));
  const byYear: Record<string, Record<string, number>> = {};
  for (const a of acts) {
    const y = a.local_start.slice(0, 4);
    const k = a.category === "Golf" ? String(a.metrics.session_type) : a.title;
    (byYear[y] ??= {})[k] = (byYear[y][k] ?? 0) + 1;
  }
  console.log(JSON.stringify({ csvRows: rows.length, imported: acts.length, byYear, sample: acts.slice(0, 40).map((a) => `${a.local_start} ${a.title} ${a.duration_seconds ? (a.duration_seconds / 3600).toFixed(1) + "h" : "—"} ${JSON.stringify({ ...a.metrics, imported: undefined })}`) }, null, 1));
}
main();
