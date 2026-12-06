/**
 * Transparent readiness ESTIMATE (not a medical or validated assessment).
 * Average of five 1–5 inputs, each oriented so higher = better, scaled 0–100:
 *   energy (as-is), soreness/hips/back/shoulders (inverted: 6 - value).
 * Optional sleep quality and stress (inverted) are included when present.
 */
export interface ReadinessInput {
  energy: number;
  soreness: number;
  hips: number;
  back: number;
  shoulders: number;
  sleep_quality?: number | null;
  stress?: number | null;
}

export function readinessEstimate(r: ReadinessInput) {
  const parts: Array<{ label: string; score: number }> = [
    { label: "Energy", score: r.energy },
    { label: "Soreness", score: 6 - r.soreness },
    { label: "Hips", score: 6 - r.hips },
    { label: "Lower back", score: 6 - r.back },
    { label: "Shoulders", score: 6 - r.shoulders },
  ];
  if (r.sleep_quality != null) parts.push({ label: "Sleep quality", score: r.sleep_quality });
  if (r.stress != null) parts.push({ label: "Stress", score: 6 - r.stress });
  const mean = parts.reduce((a, p) => a + p.score, 0) / parts.length;
  return { score: Math.round(((mean - 1) / 4) * 100), parts };
}
