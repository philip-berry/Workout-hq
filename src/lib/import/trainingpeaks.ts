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

export type TpCategory = "Strength" | "Mobility" | "Sauna" | "Running" | "Cycling" | "Swimming" | "Unclassified";

/**
 * What a TrainingPeaks "Strength" row really was, from its free-text title.
 * Returns null for rows that are notes rather than sessions.
 */
export function classifyTpStrength(title: string): { category: TpCategory; title: string; withSauna: boolean } | null {
  const t = title.toLowerCase().trim();
  const sauna = /\bsa[iu]na\b|sauna/.test(t);
  if (/detox bath/.test(t)) return null;
  const has = (re: RegExp) => re.test(t);
  if (has(/paddl|kayak/)) return { category: "Unclassified", title: "Paddle", withSauna: false };
  if (has(/basketball/)) return { category: "Unclassified", title: "Basketball", withSauna: false };
  if (has(/yard|mulch|bag carr/)) return { category: "Unclassified", title: "Yard work", withSauna: false };
  if (has(/stair/)) return { category: "Unclassified", title: "Stair stepper", withSauna: false };
  const strengthWords = has(/acac|acax|strength|lift|\bwo\b|workout|workiut|gym|basement|\bss\b/);
  const mobilityWords = has(/yoga|stretch|foam|\bfr\b|s-fr|recovery|back pad/);
  if (has(/^(walk|walking|walks?\b.*)$/) || has(/^walk jog|^stretch\/walk/)) return { category: "Unclassified", title: "Walk", withSauna: false };
  // "home strength / yoga" is a strength session; "acac yoga" / "yoga - acac" is a yoga class at the gym.
  if (mobilityWords && (!strengthWords || /yoga/.test(t) && !/strength/.test(t))) {
    const name = /yoga/.test(t) ? "Yoga" : /foam|\bfr\b|s-fr|back pad/.test(t) && !/stretch/.test(t) ? "Foam rolling" : "Stretching";
    return { category: "Mobility", title: name, withSauna: sauna };
  }
  if (sauna && !strengthWords) return { category: "Sauna", title: "Sauna", withSauna: false };
  return { category: "Strength", title: /acac|acax/.test(t) ? "Strength · ACAC" : /home|basement|homegym/.test(t) ? "Strength · home" : "Strength", withSauna: sauna };
}

export interface TpWorkout extends Omit<TpActivity, "category"> {
  category: TpCategory;
  /** Same-day gym-type rows share a visit key (runs and rides are their own visits). */
  visit: string | null;
}

const r1 = (v: number | null | undefined) => (v == null || !(v > 0) ? undefined : Math.round(v * 10) / 10);
const hrOk = (v: number | null) => (v != null && v >= 20 && v <= 250 ? Math.round(v) : undefined);

/** Map every non-"Other" row. Rows must be sorted by day. Start times continue after any golf that day. */
export function mapTpWorkouts(rows: TpRow[]): TpWorkout[] {
  const out: TpWorkout[] = [];
  const nextStart = new Map<string, number>();
  const nth = new Map<string, number>();
  const num = (r: TpRow, k: string) => {
    const v = Number(r.raw[k]);
    return r.raw[k] != null && r.raw[k] !== "" && Number.isFinite(v) ? v : null;
  };
  for (const r of rows) {
    if (r.type === "Other" || !/^\d{4}-\d{2}-\d{2}$/.test(r.day)) continue;
    let category: TpCategory;
    let title: string;
    let withSauna = false;
    if (r.type === "Run") { category = "Running"; title = "Run"; }
    else if (r.type === "Bike") { category = "Cycling"; title = "Ride"; }
    else if (r.type === "Swim") { category = "Swimming"; title = "Swim"; }
    else if (r.type === "Strength") {
      const c = classifyTpStrength(r.title);
      if (!c) continue;
      ({ category, title, withSauna } = c);
    } else { category = "Unclassified"; title = r.title || r.type; }

    const n = nth.get(r.day) ?? 0;
    nth.set(r.day, n + 1);
    const startMin = nextStart.get(r.day) ?? 12 * 60;
    const dur = r.hours != null && r.hours > 0 ? Math.round(r.hours * 3600) : null;
    nextStart.set(r.day, startMin + Math.round((dur ?? 3600) / 60));
    const local_start = `${r.day}T${pad(Math.floor(startMin / 60) % 24)}:${pad(startMin % 60)}`;
    const dist = r1(r.distance_m);
    const avg = hrOk(r.avg_hr);
    const max = hrOk(num(r, "HeartRateMax"));
    let metrics: Record<string, unknown> = {};
    if (category === "Running") metrics = { environment: "outdoor", distance_m: dist, avg_cadence_spm: r1(num(r, "CadenceAverage")), avg_hr: avg, max_hr: max };
    else if (category === "Cycling") metrics = { distance_m: dist, avg_speed_mps: r1(num(r, "VelocityAverage")), max_speed_mps: r1(num(r, "VelocityMax")), avg_power_w: r1(num(r, "PowerAverage")), max_power_w: r1(num(r, "PowerMax")), avg_cadence_rpm: r1(num(r, "CadenceAverage")), avg_hr: avg, max_hr: max };
    else if (category === "Swimming") metrics = { total_distance_m: dist, avg_hr: avg, max_hr: max };
    metrics = Object.fromEntries(Object.entries(metrics).filter(([, v]) => v !== undefined));
    metrics.imported = Object.fromEntries(Object.entries({ source: "trainingpeaks", row: r.row, title: r.title, type: r.type, avg_hr: ["Running", "Cycling", "Swimming"].includes(category) ? undefined : avg, distance_m: category === "Unclassified" ? dist : undefined, tss: num(r, "TSS") ?? undefined }).filter(([, v]) => v !== undefined));
    const notes = [r.title && r.title.toLowerCase() !== title.toLowerCase() ? `TrainingPeaks: ${r.title}` : "", withSauna ? "Included sauna" : ""].filter(Boolean).join(" · ");
    out.push({
      external_id: `tp|${r.day}|${n}`,
      category,
      title,
      local_start,
      duration_seconds: dur,
      metrics,
      notes,
      visit: category === "Running" || category === "Cycling" ? null : `tp-visit|${r.day}`,
    });
  }
  return out;
}
