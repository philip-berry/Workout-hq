import { dbError, v1 } from "@/lib/api/handler";
import { estimateOneRepMax } from "@/lib/analytics/strength";

/** Strength records per exercise from completed working sets. */
export const GET = v1("analytics:read", async ({ db, userId }) => {
  const acts = new Map<string, string>();
  for (let off = 0; off < 50000; off += 1000) {
    const r = await db.from("activities").select("id,started_at").eq("user_id", userId).eq("completed", true).eq("category", "Strength").order("id").range(off, off + 999);
    dbError(r.error);
    for (const a of r.data ?? []) acts.set(a.id, a.started_at);
    if ((r.data?.length ?? 0) < 1000) break;
  }
  const best = new Map<string, { max_weight_kg: number; max_weight_reps: number; max_weight_at: string; best_e1rm_kg: number | null; best_e1rm_at: string | null }>();
  for (let off = 0; off < 100000; off += 1000) {
    const r = await db.from("activity_sets").select("activity_id,exercise,reps,weight_kg,metrics").eq("user_id", userId).gt("weight_kg", 0).order("id").range(off, off + 999);
    dbError(r.error);
    for (const s of r.data ?? []) {
      const at = acts.get(s.activity_id);
      const m = (s.metrics ?? {}) as Record<string, unknown>;
      if (!at || !s.reps || m.set_type === "warmup" || m.is_warmup === true || (m.block_kind && m.block_kind !== "weighted")) continue;
      const cur = best.get(s.exercise) ?? { max_weight_kg: 0, max_weight_reps: 0, max_weight_at: at, best_e1rm_kg: null, best_e1rm_at: null };
      if (s.weight_kg > cur.max_weight_kg) Object.assign(cur, { max_weight_kg: s.weight_kg, max_weight_reps: s.reps, max_weight_at: at });
      const e = estimateOneRepMax(s.weight_kg, s.reps);
      if (e != null && e > (cur.best_e1rm_kg ?? 0)) Object.assign(cur, { best_e1rm_kg: Math.round(e * 10) / 10, best_e1rm_at: at });
      best.set(s.exercise, cur);
    }
    if ((r.data?.length ?? 0) < 1000) break;
  }
  return { data: [...best.entries()].map(([exercise, v]) => ({ exercise, ...v })).sort((a, b) => (b.best_e1rm_kg ?? 0) - (a.best_e1rm_kg ?? 0)), notes: "e1RM uses Epley on working sets of 1–12 reps." };
});
