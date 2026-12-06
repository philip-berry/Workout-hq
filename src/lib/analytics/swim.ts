import { M_PER_YARD, type SwimUnit } from "@/lib/units";

export interface SwimRep {
  distanceM?: number | null;
  durationS?: number | null;
  completedAt?: string | null;
}

export function swimTotals(reps: SwimRep[], opts: { completedOnly?: boolean } = {}) {
  let distanceM = 0;
  let timedDistanceM = 0;
  let timedS = 0;
  for (const r of reps) {
    if (opts.completedOnly && !r.completedAt) continue;
    const d = r.distanceM ?? 0;
    distanceM += d;
    if (r.durationS && r.durationS > 0 && d > 0) {
      timedDistanceM += d;
      timedS += r.durationS;
    }
  }
  return { distanceM, timedDistanceM, timedS };
}

/** Pace per 100 of the pool unit, using only reps that have an actual time. */
export function pacePer100(timedS: number, timedDistanceM: number, unit: SwimUnit): number | null {
  if (!timedS || !timedDistanceM) return null;
  const unitM = unit === "yd" ? M_PER_YARD : 1;
  return (timedS / timedDistanceM) * 100 * unitM;
}

export const poolToMeters = (lengthsOrDistance: number, unit: SwimUnit) =>
  unit === "yd" ? lengthsOrDistance * M_PER_YARD : lengthsOrDistance;
