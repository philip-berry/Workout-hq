import type { NextRequest } from "next/server";
import { dbError, pagination, v1 } from "@/lib/api/handler";
import { estimateOneRepMax } from "@/lib/analytics/strength";

export async function GET(req: NextRequest, rc: RouteContext<"/api/v1/exercises/[id]/history">) {
  const name = decodeURIComponent((await rc.params).id);
  return v1("activities:read", async ({ db, userId }) => {
    const { limit, offset } = pagination(req, 500);
    const sets = await db
      .from("activity_sets")
      .select("id,activity_id,exercise,position,reps,weight_kg,duration_seconds,distance_m,metrics,notes")
      .eq("user_id", userId)
      .ilike("exercise", name.replace(/[%_\\]/g, (c) => `\\${c}`))
      .order("id")
      .range(offset, offset + limit - 1);
    dbError(sets.error);
    const ids = [...new Set((sets.data ?? []).map((s) => s.activity_id))];
    const acts = ids.length ? await db.from("activities").select("id,started_at,completed").eq("user_id", userId).in("id", ids) : { data: [], error: null };
    dbError(acts.error);
    const when = new Map((acts.data ?? []).map((a) => [a.id, a.started_at]));
    const data = (sets.data ?? [])
      .filter((s) => when.has(s.activity_id))
      .map((s) => ({
        ...s,
        started_at: when.get(s.activity_id),
        set_type: (s.metrics as Record<string, unknown> | null)?.set_type ?? "working",
        estimated_1rm_kg: estimateOneRepMax(s.weight_kg, s.reps),
      }))
      .sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)) || a.position - b.position);
    return { data, exercise: name, pagination: { limit, offset } };
  })(req);
}
