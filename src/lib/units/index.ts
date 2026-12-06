/**
 * Canonical storage units: kilograms, meters, seconds, Celsius.
 * Conversion happens only for display/input.
 */
export const KG_PER_LB = 0.45359237;
export const M_PER_MILE = 1609.344;
export const M_PER_YARD = 0.9144;

export type WeightUnit = "lb" | "kg";
export type DistanceUnit = "mi" | "km";
export type SwimUnit = "yd" | "m";
export type TempUnit = "F" | "C";

export interface UnitPrefs {
  weight: WeightUnit;
  distance: DistanceUnit;
  swim: SwimUnit;
  temperature: TempUnit;
}

export const DEFAULT_UNITS: UnitPrefs = { weight: "lb", distance: "mi", swim: "yd", temperature: "F" };

const round = (v: number, dp: number) => {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
};

export const kgToDisplay = (kg: number, u: WeightUnit, dp = 1) => round(u === "kg" ? kg : kg / KG_PER_LB, dp);
export const displayToKg = (v: number, u: WeightUnit) => (u === "kg" ? v : v * KG_PER_LB);

export const metersToDisplay = (m: number, u: DistanceUnit, dp = 2) =>
  round(u === "km" ? m / 1000 : m / M_PER_MILE, dp);
export const displayToMeters = (v: number, u: DistanceUnit) => (u === "km" ? v * 1000 : v * M_PER_MILE);

export const metersToSwim = (m: number, u: SwimUnit, dp = 0) => round(u === "m" ? m : m / M_PER_YARD, dp);
export const swimToMeters = (v: number, u: SwimUnit) => (u === "m" ? v : v * M_PER_YARD);

export const cToDisplay = (c: number, u: TempUnit, dp = 0) => round(u === "C" ? c : (c * 9) / 5 + 32, dp);
export const displayToC = (v: number, u: TempUnit) => (u === "C" ? v : ((v - 32) * 5) / 9);

/** Format seconds as h:mm:ss or m:ss. */
export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || !Number.isFinite(totalSeconds)) return "—";
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** Parse "m:ss", "h:mm:ss" or plain seconds into seconds. Returns null if invalid. */
export function parseDuration(input: string): number | null {
  const t = input.trim();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const parts = t.split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

/** Pace in seconds per unit distance. */
export function pacePer(seconds: number, meters: number, unitMeters: number): number | null {
  if (!seconds || !meters || meters <= 0) return null;
  return (seconds / meters) * unitMeters;
}
