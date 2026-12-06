import type { BlockKind, SetType } from "@/lib/workout/types";

export interface StrengthSetLike {
  kind: BlockKind;
  type: SetType;
  reps?: number | null;
  weightKg?: number | null;
  durationS?: number | null;
}

/**
 * Load volume (kg x reps) with exercise-specific rules:
 *  - weighted: reps x weight
 *  - bodyweight: only external added load counts (weight > 0); bodyweight itself is unknown
 *  - assisted: excluded (recorded weight is assistance, not load)
 *  - timed / other: excluded
 * Warm-ups are excluded unless includeWarmups is true.
 */
export function setLoadVolume(s: StrengthSetLike, includeWarmups = false): number {
  if (!includeWarmups && s.type === "warmup") return 0;
  const reps = s.reps ?? 0;
  const w = s.weightKg ?? 0;
  if (reps <= 0 || w <= 0) return 0;
  if (s.kind === "weighted" || s.kind === "bodyweight") return reps * w;
  return 0;
}

export function totalLoadVolume(sets: StrengthSetLike[], includeWarmups = false): number {
  return sets.reduce((a, s) => a + setLoadVolume(s, includeWarmups), 0);
}

/** Epley estimate; only meaningful for weighted sets of 1–12 reps. */
export function estimateOneRepMax(weightKg: number | null | undefined, reps: number | null | undefined): number | null {
  if (!weightKg || !reps || weightKg <= 0 || reps <= 0 || reps > 12) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export interface HistoricalSet {
  weightKg: number | null;
  reps: number | null;
  type: SetType;
  date: string;
}

export interface PersonalRecords {
  maxWeightKg: number | null;
  bestE1rmKg: number | null;
  /** Best reps achieved at each weight (kg, rounded to 0.01). */
  repsAtWeight: Map<number, number>;
}

const wkey = (w: number) => Math.round(w * 100) / 100;

export function computeRecords(history: HistoricalSet[]): PersonalRecords {
  const pr: PersonalRecords = { maxWeightKg: null, bestE1rmKg: null, repsAtWeight: new Map() };
  for (const s of history) {
    if (s.type === "warmup" || !s.weightKg || !s.reps || s.reps <= 0) continue;
    pr.maxWeightKg = Math.max(pr.maxWeightKg ?? 0, s.weightKg);
    const e = estimateOneRepMax(s.weightKg, s.reps);
    if (e != null) pr.bestE1rmKg = Math.max(pr.bestE1rmKg ?? 0, e);
    const k = wkey(s.weightKg);
    pr.repsAtWeight.set(k, Math.max(pr.repsAtWeight.get(k) ?? 0, s.reps));
  }
  return pr;
}

export type PrKind = "weight" | "e1rm" | "reps";

/** Which records does a newly completed working set beat? Requires prior history. */
export function detectPrs(set: { weightKg?: number | null; reps?: number | null; type: SetType; kind: BlockKind }, prior: PersonalRecords): PrKind[] {
  if (set.kind !== "weighted" || set.type === "warmup") return [];
  const w = set.weightKg ?? 0;
  const r = set.reps ?? 0;
  if (w <= 0 || r <= 0) return [];
  if (prior.maxWeightKg == null) return []; // no history: nothing to beat
  const out: PrKind[] = [];
  if (w > prior.maxWeightKg + 1e-9) out.push("weight");
  const e = estimateOneRepMax(w, r);
  if (e != null && prior.bestE1rmKg != null && e > prior.bestE1rmKg + 1e-9) out.push("e1rm");
  const prev = prior.repsAtWeight.get(wkey(w));
  if (prev != null && r > prev) out.push("reps");
  return out;
}
