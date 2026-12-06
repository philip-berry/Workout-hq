"use client";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileUp } from "lucide-react";
import { useState } from "react";
import { useUser } from "@/components/providers";
import { hasFoundationMigration } from "@/lib/data/queries";
import { getSupabase } from "@/lib/supabase/client";
import { parseHistoryCsv, type HistoryReport, type ParsedHistoryRow } from "@/lib/import/history";
import { normalizeHistory, type NormalizeResult } from "@/lib/import/normalize";

const CHUNK = 500;

export default function ImportPage() {
  const { user, prefs } = useUser();
  const qc = useQueryClient();
  const migrated = useQuery({ queryKey: ["migrated"], queryFn: hasFoundationMigration, staleTime: Infinity });
  const [fileName, setFileName] = useState("");
  const [source, setSource] = useState("");
  const [tz, setTz] = useState("");
  const [text, setText] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedHistoryRow[]>([]);
  const [report, setReport] = useState<HistoryReport | null>(null);
  const [norm, setNorm] = useState<NormalizeResult | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [prefs.timezone];

  async function analyse(t: string, zone: string, src: string) {
    const parsed = parseHistoryCsv(t, { fallbackTimeZone: zone || undefined });
    setRows(parsed.rows);
    setReport(parsed.report);
    setNorm(await normalizeHistory(parsed.rows, { userId: user.id, source: src }));
    setResult([]);
  }

  async function onFile(f: File) {
    const t = await f.text();
    setFileName(f.name);
    const src = source || f.name;
    setSource(src);
    setText(t);
    await analyse(t, tz, src);
  }

  const log = (s: string) => setResult((r) => [...r, s]);

  async function importRaw() {
    if (!report) return;
    setBusy(true);
    setResult([]);
    const db = getSupabase();
    let batchId: string | null = null;
    try {
      if (migrated.data) {
        const b = await db.from("import_batches").insert({ user_id: user.id, source, status: "validated", source_row_count: report.totalRows, rejected_rows: report.rejectedRows, report: { ...report, issues: report.issues.slice(0, 500) } }).select("id").single();
        if (b.error) throw b.error;
        batchId = b.data.id;
      }
      for (let i = 0; i < rows.length; i += CHUNK) {
        setProgress(`Uploading raw records ${i + 1}–${Math.min(i + CHUNK, rows.length)} of ${rows.length}`);
        const chunk = rows.slice(i, i + CHUNK).map((r) => ({ user_id: user.id, source, row_number: r.rowNumber, raw_record: r.raw, ...(batchId ? { import_batch_id: batchId } : {}) }));
        const res = await db.from("workout_import_rows").upsert(chunk, { onConflict: "user_id,source,row_number", ignoreDuplicates: true });
        if (res.error) throw res.error;
      }
      const c = await db.from("workout_import_rows").select("row_number", { count: "exact", head: true }).eq("source", source);
      if (c.error) throw c.error;
      log(`Raw records stored for "${source}": ${c.count} (source file rows: ${report.totalRows}).`);
      log(c.count === report.totalRows ? "✓ Reconciled: stored count matches the source file." : "⚠ Counts differ — review before normalizing.");
      if (batchId) await db.from("import_batches").update({ status: "raw_imported", raw_inserted: c.count ?? 0 }).eq("id", batchId);
    } catch (e) {
      log(`Error: ${(e as { message?: string }).message ?? String(e)}`);
      if (batchId) await db.from("import_batches").update({ status: "failed" }).eq("id", batchId);
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  async function createActivities() {
    if (!norm) return;
    if (!confirm(`Create ${norm.activities.length} activities and ${norm.sets.length} sets from "${source}"? Re-running is safe: existing imported records are left untouched.`)) return;
    setBusy(true);
    const db = getSupabase();
    try {
      for (let i = 0; i < norm.activities.length; i += CHUNK) {
        setProgress(`Activities ${i + 1}–${Math.min(i + CHUNK, norm.activities.length)} of ${norm.activities.length}`);
        const r = await db.from("activities").upsert(norm.activities.slice(i, i + CHUNK), { onConflict: "id", ignoreDuplicates: true });
        if (r.error) throw r.error;
      }
      for (let i = 0; i < norm.sets.length; i += CHUNK) {
        setProgress(`Sets ${i + 1}–${Math.min(i + CHUNK, norm.sets.length)} of ${norm.sets.length}`);
        const r = await db.from("activity_sets").upsert(norm.sets.slice(i, i + CHUNK), { onConflict: "id", ignoreDuplicates: true });
        if (r.error) throw r.error;
      }
      const ids = norm.activities.map((a) => a.id);
      let actCount = 0;
      let setCount = 0;
      for (let i = 0; i < ids.length; i += 200) {
        const a = await db.from("activities").select("id", { count: "exact", head: true }).in("id", ids.slice(i, i + 200));
        const s = await db.from("activity_sets").select("id", { count: "exact", head: true }).in("activity_id", ids.slice(i, i + 200));
        actCount += a.count ?? 0;
        setCount += s.count ?? 0;
      }
      log(`Activities present: ${actCount} / ${norm.activities.length}. Sets present: ${setCount} / ${norm.sets.length}. Skipped rows (kept raw only): ${norm.skipped.length}.`);
      await qc.invalidateQueries();
    } catch (e) {
      log(`Error: ${(e as { message?: string }).message ?? String(e)}`);
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  const errors = report?.issues.filter((i) => i.level === "error") ?? [];
  const warnings = report?.issues.filter((i) => i.level === "warning") ?? [];

  return (
    <div className="pt-3">
      <Link href="/settings" aria-label="Back" className="flex size-10 items-center justify-center rounded-full bg-secondary"><ArrowLeft className="size-5" /></Link>
      <h1 className="mt-4 text-2xl font-bold">Import history</h1>
      <p className="mt-1 text-sm text-muted-foreground">The CSV is read on this device. Nothing is sent until you choose to import, and only to your own database rows. Every original value is preserved.</p>

      <label className="mt-4 flex h-20 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed text-base font-semibold text-primary">
        <FileUp className="size-5" /> {fileName || "Choose CSV file"}
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} />
      </label>

      <div className="mt-3 grid gap-3 rounded-2xl bg-card p-4 text-sm">
        <label className="block">
          <span className="mb-1 block font-medium">Source label</span>
          <input value={source} onChange={(e) => setSource(e.target.value)} onBlur={() => text && void analyse(text, tz, source)} className="h-10 w-full rounded-xl border border-input bg-transparent px-3" placeholder="e.g. strong-export-2026-12" />
          <span className="text-xs text-muted-foreground">Keep this identical on re-imports — duplicates are detected by (source, row number).</span>
        </label>
        <label className="block">
          <span className="mb-1 block font-medium">Timezone for dates without an offset</span>
          <select value={tz} onChange={(e) => { setTz(e.target.value); if (text) void analyse(text, e.target.value, source); }} className="h-10 w-full rounded-xl border border-input bg-transparent px-2">
            <option value="">None — don&apos;t guess (rows without offset are not normalized)</option>
            {zones.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </label>
      </div>

      {report && (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2 text-sm">
            {[
              ["Rows in file", report.totalRows],
              ["Valid rows", report.validRows],
              ["Rejected rows", report.rejectedRows],
              ["Distinct timestamps", report.distinctTimestamps],
              ["Distinct exercises", report.distinctExercises],
              ["Warm-up rows", report.warmupRows],
              ["Duplicate-content rows", report.duplicateContentRows],
              ["Date range", report.firstDate ? `${report.firstDate.slice(0, 10)} → ${report.lastDate?.slice(0, 10)}` : "—"],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-xl bg-card p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="font-semibold tabular">{v}</p></div>
            ))}
          </div>
          {report.missingColumns.length > 0 && <p className="text-sm text-destructive">Missing columns: {report.missingColumns.join(", ")}</p>}
          {report.extraColumns.length > 0 && <p className="text-sm text-muted-foreground">Extra columns (preserved raw): {report.extraColumns.join(", ")}</p>}
          {(errors.length > 0 || warnings.length > 0) && (
            <details className="rounded-2xl bg-card p-4 text-sm">
              <summary className="cursor-pointer font-medium">{errors.length} errors · {warnings.length} warnings</summary>
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto text-xs">
                {[...errors, ...warnings].slice(0, 300).map((i, k) => (
                  <li key={k} className={i.level === "error" ? "text-destructive" : "text-muted-foreground"}>Row {i.rowNumber ?? "-"}: [{i.code}] {i.message}</li>
                ))}
              </ul>
            </details>
          )}
          {norm && (
            <div className="rounded-2xl bg-card p-4 text-sm">
              <p className="font-medium">Normalization preview</p>
              <p className="mt-1 text-muted-foreground">{norm.activities.length} activities · {norm.sets.length} sets · {norm.skipped.length} rows kept raw-only</p>
              <p className="mt-1">{Object.entries(norm.categoryCounts).map(([c, n]) => `${c}: ${n}`).join(" · ")}</p>
              {norm.unclassifiedExercises.length > 0 && (
                <details className="mt-2"><summary className="cursor-pointer text-muted-foreground">{norm.unclassifiedExercises.length} exercises need review (Unclassified)</summary><p className="mt-1 text-xs">{norm.unclassifiedExercises.join(", ")}</p></details>
              )}
              <p className="mt-2 text-xs text-muted-foreground">Activity duration is left blank: summed exercise durations are not treated as workout duration. Swim yardage is not inferred.</p>
            </div>
          )}
          <button type="button" disabled={busy || report.missingColumns.length > 0 || !source} onClick={importRaw} className="h-14 w-full rounded-2xl bg-primary font-semibold text-primary-foreground disabled:opacity-40">1 · Store raw records ({report.totalRows})</button>
          <button type="button" disabled={busy || !norm?.activities.length} onClick={createActivities} className="h-14 w-full rounded-2xl bg-secondary font-semibold disabled:opacity-40">2 · Create activities & sets</button>
          {progress && <p className="text-sm text-muted-foreground">{progress}</p>}
          {result.map((r, i) => <p key={i} className="text-sm">{r}</p>)}
        </div>
      )}
    </div>
  );
}
