/**
 * TrainingPeaks workout-summary exports → the non-"Other" workouts (runs, rides, swims, strength,
 * and the mobility / sauna / misc sessions hidden under "Strength"), as idempotent SQL.
 *   jiti scripts/tp-workouts-import-sql.ts <user_id> <time_zone> <out.sql> <workouts.csv> [<workouts.csv> …]
 * A row is skipped when the same local day already has an activity of the same category from
 * another source (Fitbod, Garmin, sauna log, …). Gym-type rows join that day's existing visit, or
 * share a TrainingPeaks visit key. Raw rows go to workout_import_rows ("trainingpeaks_workouts").
 * Re-running inserts nothing. The output contains personal data: keep it outside the repository.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { mapTpWorkouts, parseTpWorkouts, type TpRow } from "../src/lib/import/trainingpeaks";
import { uuidv5 } from "../src/lib/import/ids";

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
  console.error("usage: tp-workouts-import-sql.ts <user_id> <time_zone> <out.sql> <workouts.csv> [<workouts.csv> …]");
  process.exit(1);
}
const q = (v: unknown) => (v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`);

async function main() {
  const rows: TpRow[] = [];
  for (const f of files) rows.push(...parseTpWorkouts(readFileSync(f, "utf8")));
  rows.sort((a, b) => a.day.localeCompare(b.day) || a.row - b.row);
  const acts = mapTpWorkouts(rows);
  const U = q(userId);
  const localDay = (col: string) => `(${col} at time zone ${q(tz)})::date`;
  const stmts = ["begin;"];
  for (const a of acts) {
    const [day, time] = a.local_start.split("T");
    const n = Number(a.external_id.split("|")[2]);
    const id = await uuidv5(`trainingpeaks|${userId}|${a.external_id}`);
    const raw = rows.find((r) => r.row === (a.metrics.imported as { row: number }).row && r.day === day)!;
    const same = a.category === "Sauna" ? `('Sauna','Steam')` : `(${q(a.category)})`;
    const dup = `exists (select 1 from public.activities x where x.user_id = ${U} and x.category in ${same} and ${localDay("x.started_at")} = ${q(day)}::date and coalesce(x.source,'') <> 'trainingpeaks')`;
    const tpVisit = a.visit ? await uuidv5(`tp-visit|${userId}|${day}`) : null;
    const visit = a.visit
      ? `coalesce((select coalesce(x.metrics->>'activity_group', x.id::text) from public.activities x where x.user_id = ${U} and ${localDay("x.started_at")} = ${q(day)}::date ` +
        `and x.category not in ('Running','Cycling','Golf') and coalesce(x.source,'') <> 'trainingpeaks' order by x.started_at, x.id limit 1), ${q(tpVisit)})`
      : "null";
    stmts.push(
      `insert into public.workout_import_rows (user_id, source, row_number, raw_record) values (${U}, 'trainingpeaks_workouts', ${Number(day.replace(/-/g, "")) * 100 + n}, ${q(JSON.stringify({ ...raw.raw, external_id: a.external_id }))}::jsonb) on conflict do nothing;`,
      `insert into public.activities (id, user_id, category, title, started_at, duration_seconds, completed, metrics, notes, source, external_id) ` +
        `select ${q(id)}, ${U}, ${q(a.category)}, ${q(a.title)}, ${q(zonedIso(day, time, tz))}, ${a.duration_seconds ?? "null"}, true, ` +
        `jsonb_strip_nulls(${q(JSON.stringify(a.metrics))}::jsonb || jsonb_build_object('activity_group', ${visit})), ${q(a.notes)}, 'trainingpeaks', ${q(a.external_id)} ` +
        `where not ${dup} on conflict do nothing;`,
    );
  }
  stmts.push("commit;");
  writeFileSync(out, stmts.join("\n"));
  const c: Record<string, number> = {};
  for (const a of acts) c[a.category] = (c[a.category] ?? 0) + 1;
  console.log(JSON.stringify({ csvRows: rows.length, candidates: acts.length, byCategory: c }));
}
main();
