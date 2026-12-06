import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, dbError, v1 } from "@/lib/api/handler";

export async function GET(req: NextRequest, rc: RouteContext<"/api/v1/imports/[id]">) {
  const id = z.uuid().safeParse((await rc.params).id);
  return v1("imports:write", async ({ db, userId }) => {
    if (!id.success) throw new ApiError(404, "not_found", "Import batch not found");
    const b = await db.from("import_batches").select("*").eq("id", id.data).eq("user_id", userId).maybeSingle();
    dbError(b.error);
    if (!b.data) throw new ApiError(404, "not_found", "Import batch not found");
    const stored = await db.from("workout_import_rows").select("row_number", { count: "exact", head: true }).eq("user_id", userId).eq("source", b.data.source);
    dbError(stored.error);
    return {
      data: {
        ...b.data,
        stored_rows_for_source: stored.count,
        reconciled: b.data.source_row_count != null ? stored.count === b.data.source_row_count : null,
      },
    };
  })(req);
}
