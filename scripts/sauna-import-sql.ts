/**
 * Sauna/steam logs → idempotent SQL for one user.
 *   jiti scripts/sauna-import-sql.ts <user_id> <time_zone> <out.sql> <log> [<log> …]
 * Logs are read in order; a later session within 15 min of an earlier one of the same type is skipped.
 * Each session joins the visit of the nearest other workout starting within 3 hours (same activity_group),
 * so a sauna after lifting is one session, not two. Re-running inserts nothing.
 * The output contains personal data: keep it outside the repository.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dedupeSessions, parseSaunaLog, saunaMetrics, type SaunaSession } from "../src/lib/import/sauna";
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

const [userId, tz, out, ...logs] = process.argv.slice(2);
if (!/^[0-9a-f-]{36}$/.test(userId ?? "") || !tz || !out || !logs.length) {
  console.error("usage: sauna-import-sql.ts <user_id> <time_zone> <out.sql> <log> [<log> …]");
  process.exit(1);
}
const q = (v: unknown) => (v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`);

async function main() {
  const all: SaunaSession[] = [];
  const report: Record<string, unknown> = {};
  for (const f of logs) {
    const p = parseSaunaLog(readFileSync(f, "utf8"));
    all.push(...p.sessions);
    report[f.split("/").pop()!] = { sessions: p.sessions.length, rejected: p.rejected };
  }
  const { kept, duplicates } = dedupeSessions(all);
  const stmts = ["begin;"];
  for (const s of kept) {
    const [date, time] = s.local_start.split("T");
    const started = zonedIso(date, time, tz);
    const id = await uuidv5(`${s.source}|${userId}|${s.external_id}`);
    const title = s.category === "Steam" ? "Steam room" : "Sauna";
    const metrics = JSON.stringify(saunaMetrics(s));
    // Visit of the nearest non-sauna/steam activity within 3 h (its group, or its id when it has none).
    const visit =
      `(select coalesce(a.metrics->>'activity_group', a.id::text) from public.activities a where a.user_id = ${q(userId)} ` +
      `and a.category not in ('Sauna','Steam') and abs(extract(epoch from (a.started_at - ${q(started)}::timestamptz))) <= 10800 ` +
      `order by abs(extract(epoch from (a.started_at - ${q(started)}::timestamptz))), a.id limit 1)`;
    stmts.push(
      `insert into public.activities (id, user_id, category, title, started_at, duration_seconds, completed, metrics, notes, source, external_id) values (` +
        `${q(id)}, ${q(userId)}, ${q(s.category)}, ${q(title)}, ${q(started)}, ${s.duration_seconds ?? "null"}, true, ` +
        `jsonb_strip_nulls(${q(metrics)}::jsonb || jsonb_build_object('activity_group', ${visit})), ${q(s.notes)}, ${q(s.source)}, ${q(s.external_id)}) on conflict do nothing;`,
    );
  }
  stmts.push("commit;");
  writeFileSync(out, stmts.join("\n"));
  const by = (xs: SaunaSession[]) => xs.reduce<Record<string, number>>((m, s) => ((m[s.category] = (m[s.category] ?? 0) + 1), m), {});
  console.log(JSON.stringify({ files: report, kept: kept.length, byCategory: by(kept), duplicates: duplicates.map((d) => `${d.source} ${d.category} ${d.local_start}`), first: kept.map((s) => s.local_start).sort()[0], last: kept.map((s) => s.local_start).sort().at(-1) }, null, 1));
}
main();
