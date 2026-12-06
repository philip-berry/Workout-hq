import { ApiError, dbError, v1 } from "@/lib/api/handler";
import { setsByActivity, summarize } from "@/lib/analytics/summary";
import { prefsFromMetadata } from "@/lib/prefs";
import { getAdminClient } from "@/lib/supabase/admin";
import type { ActivityRow, ActivitySetRow } from "@/lib/workout/types";

/** Summary over [from, to) (defaults: last 7 days). Missing metrics are null, never zero. */
export const GET = v1("analytics:read", async ({ db, userId, credentialId, req }) => {
  const sp = req.nextUrl.searchParams;
  const to = sp.get("to") ? new Date(sp.get("to")!) : new Date();
  const from = sp.get("from") ? new Date(sp.get("from")!) : new Date(to.getTime() - 7 * 86400000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) throw new ApiError(400, "invalid_range", "from/to must be valid ISO dates with from < to");
  if (to.getTime() - from.getTime() > 400 * 86400000) throw new ApiError(400, "range_too_large", "Maximum range is 400 days");
  const acts = await db.from("activities").select("id,user_id,category,title,started_at,duration_seconds,completed,metrics,notes").eq("user_id", userId).gte("started_at", from.toISOString()).lt("started_at", to.toISOString()).limit(5000);
  dbError(acts.error);
  const ids = (acts.data ?? []).filter((a) => ["Strength", "Swimming", "Running", "Cycling"].includes(a.category)).map((a) => a.id);
  const sets: ActivitySetRow[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const r = await db.from("activity_sets").select("id,user_id,activity_id,exercise,position,reps,weight_kg,duration_seconds,distance_m,metrics,notes").eq("user_id", userId).in("activity_id", ids.slice(i, i + 150)).limit(10000);
    dbError(r.error);
    sets.push(...(r.data as ActivitySetRow[]));
  }
  const admin = credentialId ? getAdminClient() : null;
  const u = admin ? (await admin.auth.admin.getUserById(userId)).data.user : (await db.auth.getUser()).data.user;
  const tz = prefsFromMetadata(u?.user_metadata).timezone;
  const s = summarize(acts.data as ActivityRow[], setsByActivity(sets), tz);
  return {
    data: {
      from: from.toISOString(),
      to: to.toISOString(),
      timezone: tz,
      activities: s.activities,
      active_days: s.activeDays,
      activities_by_category: s.byCategory,
      recorded_minutes: s.minutes,
      minutes_by_category: s.minutesByCategory,
      strength: { load_volume_kg: s.strengthVolumeKg, working_sets: s.workingSets, volume_rules: "working sets; weighted reps×kg; bodyweight added load only; assisted/timed excluded" },
      swimming_distance_m: s.swimM,
      running_distance_m: s.runM,
      cycling_distance_m: s.cycleM,
    },
  };
});
