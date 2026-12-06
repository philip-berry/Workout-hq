/**
 * Turn decoded Garmin FIT session summaries into idempotent SQL for one user.
 *   jiti scripts/garmin-import-sql.ts <sessions.json> <user_id> <out_dir>
 * sessions.json: [{file, device, session}] (see docs/garmin-import.md for the decoder).
 * Writes raw rows (workout_import_rows, source "garmin_fit"), activities (source "garmin",
 * external_id = Garmin activity id) and one summary set per swim. Every insert is
 * ON CONFLICT DO NOTHING and ids are deterministic, so re-running inserts nothing.
 * The output contains personal data: keep it outside the repository.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { garminVisits, mapGarminSession, type GarminFile } from "../src/lib/import/garmin";
import { uuidv5 } from "../src/lib/import/ids";

const [input, userId, outDir] = process.argv.slice(2);
if (!input || !/^[0-9a-f-]{36}$/.test(userId ?? "") || !outDir) {
  console.error("usage: garmin-import-sql.ts <sessions.json> <user_id> <out_dir>");
  process.exit(1);
}
const q = (v: unknown) => (v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`);
const j = (v: unknown) => `${q(JSON.stringify(v))}::jsonb`;

async function main() {
  const files = (JSON.parse(readFileSync(input, "utf8")) as GarminFile[]).sort((a, b) => a.session.start_time.localeCompare(b.session.start_time));
  mkdirSync(outDir, { recursive: true });
  const stmts: string[] = [];
  const counts: Record<string, number> = {};
  const visits = garminVisits(files);
  const visitSize = new Map<string, number>();
  for (const v of visits.values()) visitSize.set(v, (visitSize.get(v) ?? 0) + 1);
  let rowNo = 0;
  for (const f of files) {
    rowNo++;
    const a = mapGarminSession(f);
    const lead = visits.get(f.file)!;
    // Only multi-activity visits need a group key (a lone activity is its own visit).
    const group = visitSize.get(lead)! > 1 ? await uuidv5(`garmin-visit|${userId}|${lead}`) : null;
    if (group) a.metrics.activity_group = group;
    counts[a.category] = (counts[a.category] ?? 0) + 1;
    const id = await uuidv5(`garmin|${userId}|${a.external_id}`);
    const raw = { file: f.file, device: f.device ?? null, ...f.session };
    let sql =
      `insert into public.workout_import_rows (user_id, source, row_number, raw_record) values (${q(userId)}, 'garmin_fit', ${rowNo}, ${j(raw)}) on conflict do nothing;\n` +
      `insert into public.activities (id, user_id, category, title, started_at, duration_seconds, completed, metrics, notes, source, external_id) values (` +
      `${q(id)}, ${q(userId)}, ${q(a.category)}, ${q(a.title)}, ${q(a.started_at)}, ${a.duration_seconds ?? "null"}, true, ${j({ ...a.metrics, garmin: { ...(a.metrics.garmin as object), import_row: rowNo } })}, '', 'garmin', ${q(a.external_id)}) on conflict do nothing;\n`;
    // Rows imported before visit grouping existed get their group key added (only if missing).
    if (group) sql += `update public.activities set metrics = metrics || jsonb_build_object('activity_group', ${q(group)}::text) where id = ${q(id)} and source = 'garmin' and not (metrics ? 'activity_group');\n`;
    if (a.swimSet) {
      const setId = await uuidv5(`garmin-set|${userId}|${a.external_id}|0`);
      const blockId = await uuidv5(`garmin-block|${userId}|${a.external_id}|0`);
      const metrics = { block_id: blockId, block_kind: "swim", block_meta: { pool_unit: a.swimSet.pool_unit }, set_type: "working", is_warmup: false, completed_at: null, source: "garmin" };
      sql +=
        `insert into public.activity_sets (id, user_id, activity_id, exercise, position, reps, weight_kg, duration_seconds, distance_m, metrics, notes) ` +
        `select ${q(setId)}, ${q(userId)}, ${q(id)}, ${q(a.swimSet.exercise)}, 0, null, null, ${a.swimSet.duration_seconds ?? "null"}, ${a.swimSet.distance_m}, ${j(metrics)}, '' ` +
        `where exists (select 1 from public.activities where id = ${q(id)} and source = 'garmin') on conflict do nothing;\n`;
    }
    stmts.push(sql);
  }
  const CHUNK = 150;
  for (let i = 0; i < stmts.length; i += CHUNK) {
    writeFileSync(join(outDir, `garmin_${String(i / CHUNK).padStart(2, "0")}.sql`), `begin;\n${stmts.slice(i, i + CHUNK).join("")}commit;\n`);
  }
  console.log(JSON.stringify({ files: files.length, chunks: Math.ceil(stmts.length / CHUNK), byCategory: counts }));
}
main();
