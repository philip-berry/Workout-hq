import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { STRENGTH_LIBRARY } from "@/lib/exercises/library";
import type { KnownExercise } from "@/lib/nl/parse-workout";

const cache = new Map<string, { at: number; list: KnownExercise[] }>();
const TTL = 10 * 60_000;

/** The user's exercise names with use counts (plus the built-in library), for name matching. */
export async function knownExercises(db: SupabaseClient, userId: string): Promise<KnownExercise[]> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL) return hit.list;
  const counts = new Map<string, number>();
  for (let offset = 0; offset < 100_000; offset += 1000) {
    const r = await db.from("activity_sets").select("exercise").eq("user_id", userId).order("id").range(offset, offset + 999);
    if (r.error) break;
    for (const x of r.data as Array<{ exercise: string }>) counts.set(x.exercise, (counts.get(x.exercise) ?? 0) + 1);
    if (r.data.length < 1000) break;
  }
  for (const e of STRENGTH_LIBRARY) if (!counts.has(e.name)) counts.set(e.name, 0);
  const list = [...counts.entries()].map(([name, count]) => ({ name, count }));
  cache.set(userId, { at: Date.now(), list });
  return list;
}

export function forgetKnownExercises(userId: string) {
  cache.delete(userId);
}
