import type { AnyCategory } from "../activities/categories";

export interface ClassifyInput {
  exercise: string;
  reps: number | null;
  weightKg: number | null;
  durationS: number | null;
  distanceM: number | null;
}

/**
 * Conservative exercise -> category rules. Anything uncertain becomes
 * "Unclassified" for human review rather than being guessed.
 * Note: stroke names alone ("Butterfly") are NOT treated as swimming because
 * they collide with strength machines (pec deck "butterfly").
 */
const RULES: Array<[RegExp, AnyCategory]> = [
  [/\bswim/i, "Swimming"],
  [/\bsauna\b/i, "Sauna"],
  [/\bsteam\b/i, "Steam"],
  [/\bgolf\b|driving range|\bputting\b/i, "Golf"],
  [/\bcycl|\bbik(e|ing)\b|\bspin(ning)?\b|peloton/i, "Cycling"],
  [/\brun(ning)?\b|\bjog/i, "Running"],
  [/stretch|mobility|\byoga\b|foam roll|\bcars\b/i, "Mobility"],
];

export function classifyExercise(
  row: ClassifyInput,
  aliases: Map<string, AnyCategory> = new Map(),
): { category: AnyCategory; reason: string } {
  const key = row.exercise.trim().toLowerCase();
  const alias = aliases.get(key);
  if (alias) return { category: alias, reason: "alias" };
  for (const [re, cat] of RULES) if (re.test(row.exercise)) return { category: cat, reason: `rule:${re.source}` };
  if (/treadmill|elliptical|rower|rowing|stair|walk/i.test(row.exercise)) {
    return { category: "Unclassified", reason: "ambiguous_cardio" };
  }
  if ((row.reps ?? 0) > 0 || (row.weightKg ?? 0) > 0) return { category: "Strength", reason: "has_reps_or_weight" };
  return { category: "Unclassified", reason: "no_signal" };
}
