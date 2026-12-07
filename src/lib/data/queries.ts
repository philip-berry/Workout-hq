"use client";
import { getSupabase } from "@/lib/supabase/client";
import type { ActivityRow, ActivitySetRow } from "@/lib/workout/types";
import type { AnyCategory } from "@/lib/activities/categories";

const ACT_COLS = "id,user_id,category,title,started_at,duration_seconds,completed,metrics,notes";
const SET_COLS = "id,user_id,activity_id,exercise,position,reps,weight_kg,duration_seconds,distance_m,metrics,notes";

function check<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export async function fetchActivities(opts: {
  from?: string;
  to?: string;
  category?: AnyCategory | null;
  completedOnly?: boolean;
  limit?: number;
  offset?: number;
  ids?: string[];
} = {}): Promise<ActivityRow[]> {
  let q = getSupabase().from("activities").select(ACT_COLS).order("started_at", { ascending: false }).order("id");
  if (opts.from) q = q.gte("started_at", opts.from);
  if (opts.to) q = q.lt("started_at", opts.to);
  if (opts.category) q = q.eq("category", opts.category);
  if (opts.completedOnly) q = q.eq("completed", true);
  if (opts.ids) q = q.in("id", opts.ids);
  const limit = opts.limit ?? 1000;
  q = q.range(opts.offset ?? 0, (opts.offset ?? 0) + limit - 1);
  return check(await q) as ActivityRow[];
}

/** Fetch all rows in pages (PostgREST caps responses at 1000 by default). */
export async function fetchAllActivities(opts: { from?: string; to?: string; category?: AnyCategory | null } = {}) {
  const out: ActivityRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await fetchActivities({ ...opts, completedOnly: true, limit: 1000, offset });
    out.push(...page);
    if (page.length < 1000 || out.length > 50000) break;
  }
  return out;
}

export async function fetchActivity(id: string) {
  const db = getSupabase();
  const [a, s] = await Promise.all([
    db.from("activities").select(ACT_COLS).eq("id", id).maybeSingle(),
    db.from("activity_sets").select(SET_COLS).eq("activity_id", id).order("position"),
  ]);
  return { activity: check(a) as ActivityRow | null, sets: check(s) as ActivitySetRow[] };
}

export async function fetchSetsForActivities(ids: string[]): Promise<ActivitySetRow[]> {
  if (!ids.length) return [];
  const out: ActivitySetRow[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150);
    for (let offset = 0; ; offset += 1000) {
      const r = await getSupabase().from("activity_sets").select(SET_COLS).in("activity_id", chunk).order("activity_id").order("position").order("id").range(offset, offset + 999);
      const rows = check(r) as ActivitySetRow[];
      out.push(...rows);
      if (rows.length < 1000) break;
    }
  }
  return out;
}

/** Previous sets for an exercise (case-insensitive exact name), newest first, with dates. */
export async function fetchExerciseHistory(exercise: string, opts: { excludeActivityId?: string; limit?: number } = {}) {
  const db = getSupabase();
  let q = db.from("activity_sets").select(SET_COLS).ilike("exercise", exercise.replace(/[%_\\]/g, (c) => `\\${c}`)).limit(opts.limit ?? 400);
  if (opts.excludeActivityId) q = q.neq("activity_id", opts.excludeActivityId);
  const sets = check(await q) as ActivitySetRow[];
  const ids = [...new Set(sets.map((s) => s.activity_id))];
  const acts = ids.length ? await fetchActivities({ ids, completedOnly: true, limit: ids.length }) : [];
  const byId = new Map(acts.map((a) => [a.id, a]));
  return sets
    .filter((s) => byId.has(s.activity_id))
    .map((s) => ({ ...s, started_at: byId.get(s.activity_id)!.started_at }))
    .sort((a, b) => (a.started_at === b.started_at ? a.position - b.position : b.started_at.localeCompare(a.started_at)));
}

export async function searchExerciseActivityIds(term: string): Promise<string[]> {
  const r = await getSupabase()
    .from("activity_sets")
    .select("activity_id")
    .ilike("exercise", `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`)
    .limit(2000);
  return [...new Set((check(r) as { activity_id: string }[]).map((x) => x.activity_id))];
}

export async function distinctExerciseNames(): Promise<string[]> {
  const out = new Set<string>();
  for (let offset = 0; offset < 30000; offset += 1000) {
    const r = await getSupabase().from("activity_sets").select("exercise").order("id").range(offset, offset + 999);
    const rows = check(r) as { exercise: string }[];
    rows.forEach((x) => out.add(x.exercise));
    if (rows.length < 1000) break;
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}

export interface RecoveryRow {
  id: string;
  user_id: string;
  date: string;
  energy: number;
  soreness: number;
  hips: number;
  back: number;
  shoulders: number;
  sleep_hours?: number | null;
  sleep_quality?: number | null;
  stress?: number | null;
  notes?: string | null;
}

export async function fetchRecovery(limit = 60): Promise<RecoveryRow[]> {
  const r = await getSupabase().from("recovery_checkins").select("*").order("date", { ascending: false }).limit(limit);
  return check(r) as RecoveryRow[];
}

export interface LegacySession {
  id: string;
  date: string;
  title: string;
  category: string;
  minutes: number | null;
  yards: number | null;
  notes: string | null;
  completed: boolean;
}

export async function fetchLegacySessions(): Promise<LegacySession[]> {
  const r = await getSupabase().from("workout_sessions").select("id,date,title,category,minutes,yards,notes,completed").order("date", { ascending: false }).limit(500);
  return check(r) as LegacySession[];
}

/** Whether the foundation migration has been applied (feature detection). */
let migrationCache: Promise<boolean> | null = null;
export function hasFoundationMigration(): Promise<boolean> {
  if (!migrationCache) {
    migrationCache = Promise.resolve(
      getSupabase().from("profiles").select("user_id", { head: true, count: "exact" }),
    ).then(({ error }) => !error);
  }
  return migrationCache;
}

export async function deleteActivity(id: string, userId: string) {
  const db = getSupabase();
  const s = await db.from("activity_sets").delete().eq("activity_id", id).eq("user_id", userId);
  if (s.error) throw new Error(s.error.message);
  const a = await db.from("activities").delete().eq("id", id).eq("user_id", userId);
  if (a.error) throw new Error(a.error.message);
}

/** activity_id + duration for every set (used to estimate session time). Paged, ~12 requests for 11k sets. */
type SetTimingRow = { activity_id: string; duration_seconds: number | null; distance_m: number | null; reps: number | null };
export async function fetchAllSetTimings(): Promise<SetTimingRow[]> {
  const out: SetTimingRow[] = [];
  for (let offset = 0; offset < 200000; offset += 1000) {
    const r = await getSupabase().from("activity_sets").select("activity_id,duration_seconds,distance_m,reps").order("id").range(offset, offset + 999);
    const rows = (check(r) as SetTimingRow[]).map((x) => ({ ...x, distance_m: x.distance_m == null ? null : Number(x.distance_m) }));
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/** Exercise names with how often each was logged (for natural-language name matching). */
export async function exerciseNameCounts(): Promise<Array<{ name: string; count: number }>> {
  const counts = new Map<string, number>();
  for (let offset = 0; offset < 100000; offset += 1000) {
    const r = await getSupabase().from("activity_sets").select("exercise").order("id").range(offset, offset + 999);
    const rows = check(r) as { exercise: string }[];
    rows.forEach((x) => counts.set(x.exercise, (counts.get(x.exercise) ?? 0) + 1));
    if (rows.length < 1000) break;
  }
  return [...counts.entries()].map(([name, count]) => ({ name, count }));
}

/** Yearly totals from years without session records. [] before the yearly_totals migration. */
export async function fetchYearlyTotals(): Promise<Array<{ year: number; category: string; distance_m: number | null; duration_seconds: number | null; source: string }>> {
  const r = await getSupabase().from("yearly_totals").select("year,category,distance_m,duration_seconds,source").order("year");
  if (r.error) return [];
  return (r.data ?? []).map((x) => ({ ...x, distance_m: x.distance_m == null ? null : Number(x.distance_m) }));
}

// ---------------------------------------------------------------- golf courses
export interface GolfCourseRow { id: string; name: string; country: string; region: string | null; aliases: string[]; notes: string | null }

/** Courses the owner has played; null when the golf_courses migration is not applied. */
export async function fetchGolfCourses(): Promise<GolfCourseRow[] | null> {
  const r = await getSupabase().from("golf_courses").select("id,name,country,region,aliases,notes").order("name").order("id");
  if (r.error) return null;
  return (r.data ?? []).map((c) => ({ ...c, aliases: c.aliases ?? [] }));
}

export async function addGolfCourse(c: { name: string; country: string; region: string | null }) {
  return check(await getSupabase().from("golf_courses").insert({ name: c.name.trim(), country: c.country.trim(), region: c.region?.trim() || null }).select("id").single());
}

export async function deleteGolfCourse(id: string) {
  check(await getSupabase().from("golf_courses").delete().eq("id", id));
}
