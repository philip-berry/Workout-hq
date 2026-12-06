import { ApiError, dbError, parseBody, v1 } from "@/lib/api/handler";
import { HISTORY_COLUMNS } from "@/lib/import/history";
import { importRowsSchema } from "@/lib/validation/schemas";

/**
 * Submit raw historical rows (≤1000 per request). dry_run (default true)
 * validates only. Rows are stored verbatim in workout_import_rows; duplicates
 * by (source,row_number) are ignored, so retries are safe.
 */
export const POST = v1(
  "imports:write",
  async ({ db, userId, req }) => {
    const input = await parseBody(req, importRowsSchema);
    const issues: Array<{ row_number: number; message: string }> = [];
    const seen = new Set<number>();
    for (const r of input.rows) {
      if (seen.has(r.row_number)) issues.push({ row_number: r.row_number, message: "duplicate row_number in request" });
      seen.add(r.row_number);
      const missing = HISTORY_COLUMNS.filter((c) => !(c in r.raw_record));
      if (missing.length) issues.push({ row_number: r.row_number, message: `missing columns: ${missing.join(", ")}` });
      if (!r.raw_record.Date?.trim() || !r.raw_record.Exercise?.trim()) issues.push({ row_number: r.row_number, message: "Date and Exercise are required" });
    }
    if (input.dry_run) return Response.json({ data: { dry_run: true, received: input.rows.length, issues } }, { status: 200 });
    if (issues.some((i) => i.message.startsWith("duplicate"))) throw new ApiError(422, "validation_failed", "Duplicate row_number values", issues);

    let batchId = input.batch_id ?? null;
    if (batchId) {
      const b = await db.from("import_batches").select("id,source").eq("id", batchId).eq("user_id", userId).maybeSingle();
      dbError(b.error);
      if (!b.data) throw new ApiError(404, "not_found", "Import batch not found");
      if (b.data.source !== input.source) throw new ApiError(422, "source_mismatch", "Batch source differs from request source");
    } else {
      const b = await db.from("import_batches").insert({ user_id: userId, source: input.source, status: "pending", source_row_count: input.source_row_count ?? null }).select("id").single();
      dbError(b.error);
      batchId = b.data!.id;
    }
    const nums = input.rows.map((r) => r.row_number);
    const before = await db.from("workout_import_rows").select("row_number").eq("user_id", userId).eq("source", input.source).in("row_number", nums);
    dbError(before.error);
    const existing = new Set((before.data ?? []).map((x) => x.row_number));
    const fresh = input.rows.filter((r) => !existing.has(r.row_number)).map((r) => ({ user_id: userId, source: input.source, row_number: r.row_number, raw_record: r.raw_record, import_batch_id: batchId }));
    if (fresh.length) {
      const ins = await db.from("workout_import_rows").upsert(fresh, { onConflict: "user_id,source,row_number", ignoreDuplicates: true });
      dbError(ins.error);
    }
    const cur = await db.from("import_batches").select("raw_inserted,raw_duplicates").eq("id", batchId).single();
    dbError(cur.error);
    await db.from("import_batches").update({ status: "raw_imported", raw_inserted: (cur.data!.raw_inserted ?? 0) + fresh.length, raw_duplicates: (cur.data!.raw_duplicates ?? 0) + existing.size }).eq("id", batchId).eq("user_id", userId);
    return { data: { batch_id: batchId, received: input.rows.length, inserted: fresh.length, duplicates: existing.size, issues } };
  },
  { write: true, action: "import.rows" },
);
