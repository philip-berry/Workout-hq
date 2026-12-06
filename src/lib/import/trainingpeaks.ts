/**
 * TrainingPeaks "workout summary" export (workouts.csv) → activities. Pure.
 * Used for the owner's manually logged "Other" workouts, which are golf (the TrainingPeaks file
 * export only contains device files, so these never arrived with the FIT import).
 * The CSV has a date but no time of day: sessions start at 12:00 local, and a second session on
 * the same day starts when the previous one ends.
 */
import { parseCsv } from "./csv";

export interface TpRow {
  row: number;
  title: string;
  type: string;
  day: string;
  hours: number | null;
  distance_m: number | null;
  avg_hr: number | null;
  raw: Record<string, string>;
}

export function parseTpWorkouts(text: string, firstRow = 1): TpRow[] {
  const [head, ...rows] = parseCsv(text.replace(/^﻿/, ""));
  if (!head) return [];
  const ix = (name: string) => head.indexOf(name);
  const num = (s: string | undefined) => {
    const v = s == null || s.trim() === "" ? NaN : Number(s);
    return Number.isFinite(v) ? v : null;
  };
  return rows
    .filter((r) => r.some((c) => c.trim()))
    .map((r, i) => ({
      row: firstRow + i,
      title: (r[ix("Title")] ?? "").trim(),
      type: (r[ix("WorkoutType")] ?? "").trim(),
      day: (r[ix("WorkoutDay")] ?? "").trim(),
      hours: num(r[ix("TimeTotalInHours")]),
      distance_m: num(r[ix("DistanceInMeters")]),
      avg_hr: num(r[ix("HeartRateAverage")]),
      raw: Object.fromEntries(head.map((h, k) => [h, r[k] ?? ""]).filter(([, v]) => v !== "")),
    }));
}

export interface TpActivity {
  external_id: string;
  category: "Golf" | "Unclassified";
  title: string;
  local_start: string; // YYYY-MM-DDTHH:MM
  duration_seconds: number | null;
  metrics: Record<string, unknown>;
  notes: string;
}

/** Non-golf activities sometimes logged as "Other". */
const NOT_GOLF: Array<[RegExp, string]> = [
  [/kayak|paddl|canoe/i, "Kayaking"],
  [/hik(e|ing)/i, "Hike"],
];
const STOP = new Set(["golf", "best", "round", "hour", "hours", "walk", "walking", "ride", "riding", "cart", "range", "practice", "the", "at"]);

const SHORT_WORDS = new Set(["new", "old", "oak", "bay", "inn", "red", "elm", "sea", "sun", "fox", "pin", "the", "of"]);

function titleCase(w: string) {
  // Short abbreviations (wvu, scc, gb) in capitals; ordinary short words stay title case.
  if (w.length <= 3 && /^[a-z]+$/i.test(w) && !SHORT_WORDS.has(w.toLowerCase())) return w.toUpperCase();
  return w[0].toUpperCase() + w.slice(1).toLowerCase();
}

/** Read what the title tells us: course name, range/practice, walking, a plausible score. */
export function golfFromTitle(title: string, hours: number | null) {
  const t = title.toLowerCase();
  const words = t.replace(/[-–—:,]/g, " ").split(/\s+/).filter(Boolean);
  const nums = words.filter((w) => /^\d+$/.test(w)).map(Number);
  const score = nums.find((n) => n >= 60 && n <= 130);
  const courseWords = words.filter((w) => !/^\d+$/.test(w) && !STOP.has(w));
  const session_type: "round" | "range" | "practice" = /range/.test(t) ? "range" : hours != null && hours < 1.5 ? "practice" : "round";
  return {
    session_type,
    course: session_type === "round" && courseWords.length ? courseWords.map(titleCase).join(" ") : undefined,
    score,
    transport: /\bwalk/.test(t) ? ("walking" as const) : /\b(cart|ride|riding)\b/.test(t) ? ("riding" as const) : undefined,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Map the "Other" rows (golf, unless the title clearly says otherwise). Rows must be sorted by day. */
export function mapTpOther(rows: TpRow[]): TpActivity[] {
  const out: TpActivity[] = [];
  const nextStart = new Map<string, number>(); // day -> minutes after midnight
  const nth = new Map<string, number>(); // day -> "Other" sessions seen that day
  for (const r of rows) {
    if (r.type !== "Other" || !/^\d{4}-\d{2}-\d{2}$/.test(r.day)) continue;
    const n = nth.get(r.day) ?? 0;
    nth.set(r.day, n + 1);
    // Stable across re-exports and file order: date + position that day.
    const external_id = `tp-other|${r.day}|${n}`;
    const startMin = nextStart.get(r.day) ?? 12 * 60;
    const dur = r.hours != null && r.hours > 0 ? Math.round(r.hours * 3600) : null;
    nextStart.set(r.day, startMin + Math.round((dur ?? 4 * 3600) / 60));
    const local_start = `${r.day}T${pad(Math.floor(startMin / 60) % 24)}:${pad(startMin % 60)}`;
    const dist = r.distance_m != null && r.distance_m > 0 ? Math.round(r.distance_m * 10) / 10 : undefined;
    const imported = { source: "trainingpeaks", row: r.row, title: r.title, avg_hr: r.avg_hr ?? undefined };
    const other = NOT_GOLF.find(([re]) => re.test(r.title));
    if (other) {
      out.push({ external_id, category: "Unclassified", title: other[1], local_start, duration_seconds: dur, metrics: { imported: { ...imported, distance_m: dist } }, notes: "" });
      continue;
    }
    const g = golfFromTitle(r.title, r.hours);
    const metrics: Record<string, unknown> = { session_type: g.session_type };
    if (g.course) metrics.course = g.course;
    if (g.score != null) metrics.score = g.score;
    if (g.transport) metrics.transport = g.transport;
    if (dist != null) metrics.distance_walked_m = dist;
    metrics.imported = imported;
    const title = g.session_type === "range" ? "Driving range" : g.session_type === "practice" ? "Golf practice" : g.course ? `Golf · ${g.course}` : "Golf";
    out.push({ external_id, category: "Golf", title, local_start, duration_seconds: dur, metrics, notes: r.title && r.title.toLowerCase() !== "golf" ? `TrainingPeaks: ${r.title}` : "" });
  }
  return out;
}
