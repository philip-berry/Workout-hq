import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { activityCreateSchema } from "@/lib/validation/schemas";
import { ApiError, dbError } from "./handler";

export const ACT_COLS = "id,category,title,started_at,duration_seconds,completed,metrics,notes";
export const SET_COLS = "id,activity_id,exercise,position,reps,weight_kg,duration_seconds,distance_m,metrics,notes";

export async function createActivity(db: SupabaseClient, userId: string, input: z.infer<typeof activityCreateSchema>, opts: { source?: string } = {}) {
  const id = input.id ?? crypto.randomUUID();
  const existing = await db.from("activities").select(ACT_COLS).eq("id", id).eq("user_id", userId).maybeSingle();
  dbError(existing.error);
  if (existing.data) return { activity: existing.data, created: false };
  // an id owned by another user must not be revealed or overwritten
  const clash = await db.from("activities").select("id", { head: true, count: "exact" }).eq("id", id);
  if ((clash.count ?? 0) > 0) throw new ApiError(409, "id_conflict", "Activity id already in use");

  const row = {
    id,
    user_id: userId,
    category: input.category,
    title: input.title,
    started_at: input.started_at,
    duration_seconds: input.duration_seconds ?? null,
    completed: input.completed,
    notes: input.notes ?? "",
    metrics: { ...input.metrics, schema_version: 1, source: opts.source ?? "api", ...(input.external_id ? { external_id: input.external_id } : {}) },
  };
  const ins = await db.from("activities").insert(row).select(ACT_COLS).single();
  dbError(ins.error);
  let position = 0;
  const sets = input.blocks.flatMap((b) => {
    const blockId = crypto.randomUUID();
    return b.sets.map((s) => ({
      id: s.id ?? crypto.randomUUID(),
      user_id: userId,
      activity_id: id,
      exercise: b.name,
      position: position++,
      reps: s.reps ?? null,
      weight_kg: s.weight_kg ?? null,
      duration_seconds: s.duration_seconds ?? null,
      distance_m: s.distance_m ?? null,
      notes: s.notes ?? "",
      metrics: {
        block_id: blockId,
        block_kind: b.kind,
        block_meta: b.meta,
        block_notes: b.notes ?? null,
        set_type: s.type,
        is_warmup: s.type === "warmup",
        rpe: s.rpe ?? null,
        side: s.side ?? null,
        completed_at: s.completed ? input.started_at : null,
      },
    }));
  });
  if (sets.length) {
    const r = await db.from("activity_sets").insert(sets);
    if (r.error) {
      await db.from("activities").delete().eq("id", id).eq("user_id", userId);
      dbError(r.error);
    }
  }
  return { activity: ins.data, created: true };
}
