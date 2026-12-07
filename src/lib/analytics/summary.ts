import type { AnyCategory } from "@/lib/activities/categories";
import { localDateKey, weekStartKey } from "@/lib/dates";
import type { ActivityRow, ActivitySetRow, BlockKind, SetType } from "@/lib/workout/types";
import { setLoadVolume } from "./strength";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Sum that stays null when no input value was known (missing ≠ zero). */
function sumKnown(values: Array<number | null>): number | null {
  let any = false;
  let t = 0;
  for (const v of values) if (v != null) { any = true; t += v; }
  return any ? t : null;
}

export function setsByActivity(sets: ActivitySetRow[]) {
  const m = new Map<string, ActivitySetRow[]>();
  for (const s of sets) {
    const arr = m.get(s.activity_id);
    if (arr) arr.push(s);
    else m.set(s.activity_id, [s]);
  }
  return m;
}

export function setKind(s: ActivitySetRow): BlockKind {
  return ((s.metrics?.block_kind as BlockKind) ?? (s.weight_kg ? "weighted" : "bodyweight"));
}
export function setType(s: ActivitySetRow): SetType {
  return (s.metrics?.set_type as SetType) ?? (s.metrics?.is_warmup ? "warmup" : "working");
}

/**
 * Distance a set covered. Imported sets sometimes record the distance of one rep with a rep
 * count (Fitbod swims: 25 m × 20 lengths), so reps > 1 multiply; app swim sets are one rep each.
 */
export function setDistanceM(s: { distance_m: number | null; reps?: number | null }): number | null {
  if (s.distance_m == null || !(s.distance_m > 0)) return null;
  return s.distance_m * (s.reps != null && s.reps > 1 ? s.reps : 1);
}

export function activityDistanceM(a: ActivityRow, sets: ActivitySetRow[] = []): number | null {
  const m = a.metrics ?? {};
  if (a.category === "Swimming") return num(m.total_distance_m) ?? sumKnown(sets.map(setDistanceM));
  if (a.category === "Running" || a.category === "Cycling") return num(m.distance_m) ?? sumKnown(sets.map(setDistanceM));
  return null;
}

export function strengthVolumeKg(sets: ActivitySetRow[]): number | null {
  if (!sets.length) return null;
  return sets.reduce((acc, s) => acc + setLoadVolume({ kind: setKind(s), type: setType(s), reps: s.reps, weightKg: s.weight_kg }), 0);
}

export interface PeriodSummary {
  activities: number;
  activeDays: number;
  byCategory: Partial<Record<AnyCategory, number>>;
  /** Minutes with a recorded duration (null if none recorded). */
  minutes: number | null;
  minutesByCategory: Partial<Record<AnyCategory, number | null>>;
  strengthVolumeKg: number | null;
  workingSets: number;
  swimM: number | null;
  runM: number | null;
  cycleM: number | null;
}

export function summarize(acts: ActivityRow[], sets: Map<string, ActivitySetRow[]>, tz: string): PeriodSummary {
  const days = new Set<string>();
  const byCategory: PeriodSummary["byCategory"] = {};
  const minsByCat: Record<string, Array<number | null>> = {};
  const swim: Array<number | null> = [];
  const run: Array<number | null> = [];
  const cyc: Array<number | null> = [];
  let vol: number | null = null;
  let workingSets = 0;
  for (const a of acts) {
    if (!a.completed) continue;
    days.add(localDateKey(a.started_at, tz));
    byCategory[a.category] = (byCategory[a.category] ?? 0) + 1;
    (minsByCat[a.category] ??= []).push(a.duration_seconds != null ? a.duration_seconds / 60 : null);
    const s = sets.get(a.id) ?? [];
    if (a.category === "Strength") {
      const v = strengthVolumeKg(s);
      if (v != null) vol = (vol ?? 0) + v;
      workingSets += s.filter((x) => setType(x) !== "warmup").length;
    }
    if (a.category === "Swimming") swim.push(activityDistanceM(a, s));
    if (a.category === "Running") run.push(activityDistanceM(a, s));
    if (a.category === "Cycling") cyc.push(activityDistanceM(a, s));
  }
  const minutesByCategory = Object.fromEntries(Object.entries(minsByCat).map(([k, v]) => [k, sumKnown(v)])) as PeriodSummary["minutesByCategory"];
  return {
    activities: Object.values(byCategory).reduce((a, b) => a + (b ?? 0), 0),
    activeDays: days.size,
    byCategory,
    minutes: sumKnown(Object.values(minutesByCategory).map((v) => v ?? null)),
    minutesByCategory,
    strengthVolumeKg: vol,
    workingSets,
    swimM: sumKnown(swim),
    runM: sumKnown(run),
    cycleM: sumKnown(cyc),
  };
}

/** Buckets of activities per week (Monday start) in the user's timezone. */
export function weeklySeries(acts: ActivityRow[], tz: string, value: (a: ActivityRow) => number | null) {
  const m = new Map<string, number>();
  for (const a of acts) {
    if (!a.completed) continue;
    const v = value(a);
    if (v == null) continue;
    const k = weekStartKey(localDateKey(a.started_at, tz));
    m.set(k, (m.get(k) ?? 0) + v);
  }
  return m;
}
