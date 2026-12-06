import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, dbError, parseBody, v1 } from "@/lib/api/handler";
import { ACT_COLS, SET_COLS } from "@/lib/api/activities";
import { activityPatchSchema, metricsByCategory } from "@/lib/validation/schemas";
import { isActivityCategory } from "@/lib/activities/categories";

const idSchema = z.uuid();

export async function GET(req: NextRequest, rc: RouteContext<"/api/v1/activities/[id]">) {
  const id = idSchema.safeParse((await rc.params).id);
  return v1("activities:read", async ({ db, userId }) => {
    if (!id.success) throw new ApiError(404, "not_found", "Activity not found");
    const a = await db.from("activities").select(ACT_COLS).eq("id", id.data).eq("user_id", userId).maybeSingle();
    dbError(a.error);
    if (!a.data) throw new ApiError(404, "not_found", "Activity not found");
    const s = await db.from("activity_sets").select(SET_COLS).eq("activity_id", id.data).eq("user_id", userId).order("position");
    dbError(s.error);
    return { data: { ...a.data, sets: s.data } };
  })(req);
}

export async function PATCH(req: NextRequest, rc: RouteContext<"/api/v1/activities/[id]">) {
  const id = idSchema.safeParse((await rc.params).id);
  return v1(
    "activities:write",
    async ({ db, userId }) => {
      if (!id.success) throw new ApiError(404, "not_found", "Activity not found");
      const patch = await parseBody(req, activityPatchSchema);
      const cur = await db.from("activities").select("category,metrics").eq("id", id.data).eq("user_id", userId).maybeSingle();
      dbError(cur.error);
      if (!cur.data) throw new ApiError(404, "not_found", "Activity not found");
      const update: Record<string, unknown> = { ...patch };
      if (patch.notes === null) update.notes = ""; // NOT NULL column
      if (patch.metrics) {
        if (isActivityCategory(cur.data.category)) metricsByCategory[cur.data.category].parse(patch.metrics);
        update.metrics = { ...(cur.data.metrics ?? {}), ...patch.metrics };
      }
      const r = await db.from("activities").update(update).eq("id", id.data).eq("user_id", userId).select(ACT_COLS).single();
      dbError(r.error);
      return Response.json({ data: r.data }, { status: 200 });
    },
    { write: true, action: "activity.update" },
  )(req);
}
