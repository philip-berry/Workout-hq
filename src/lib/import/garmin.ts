/**
 * Garmin FIT activity summaries (one `session` message per file) → activity rows.
 * Pure: the FIT decoding happens outside (see docs/garmin-import.md); this maps the
 * decoded session fields. Canonical units already match (m, s); 0 means "not measured".
 */
import type { AnyCategory } from "@/lib/activities/categories";

export interface FitSession {
  start_time: string;
  sport?: string | null;
  sub_sport?: string | null;
  total_elapsed_time?: number | null;
  total_timer_time?: number | null;
  total_distance?: number | null;
  total_ascent?: number | null;
  avg_speed?: number | null;
  enhanced_avg_speed?: number | null;
  max_speed?: number | null;
  enhanced_max_speed?: number | null;
  avg_heart_rate?: number | null;
  max_heart_rate?: number | null;
  avg_power?: number | null;
  max_power?: number | null;
  avg_cadence?: number | null;
  total_calories?: number | null;
  pool_length?: number | null;
  pool_length_unit?: string | null;
  num_active_lengths?: number | null;
}

export interface GarminFile {
  file: string;
  session: FitSession;
  device?: string | null;
}

export interface GarminActivity {
  external_id: string;
  category: AnyCategory;
  title: string;
  started_at: string;
  duration_seconds: number | null;
  metrics: Record<string, unknown>;
  /** One summary swim set (distance + swim time), so the swim detail view has a total. */
  swimSet: { exercise: string; distance_m: number; duration_seconds: number | null; pool_unit: "yd" | "m" } | null;
}

const pos = (v: number | null | undefined) => (v != null && Number.isFinite(v) && v > 0 ? v : undefined);
const r1 = (v: number | undefined) => (v == null ? undefined : Math.round(v * 10) / 10);
const hr = (v: number | null | undefined) => {
  const x = pos(v);
  return x != null && x >= 20 && x <= 250 ? Math.round(x) : undefined;
};
const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** Garmin activity id from an export file name: `user.2018-02-06-….GarminPush.17678271807.fit.gz` or `16887755360.fit.gz`. */
export function garminActivityId(file: string): string {
  const base = file.split("/").pop() ?? file;
  const push = /GarminPush\.(\d+)\.fit/i.exec(base);
  if (push) return push[1];
  const plain = /^(\d+)\.fit/i.exec(base);
  if (plain) return plain[1];
  return base.replace(/\.fit(\.gz)?$/i, "");
}

const SPORT: Record<string, { category: AnyCategory; title: string }> = {
  training: { category: "Strength", title: "Strength training" },
  swimming: { category: "Swimming", title: "Pool swim" },
  running: { category: "Running", title: "Run" },
  cycling: { category: "Cycling", title: "Ride" },
  hiking: { category: "Unclassified", title: "Hike" },
  walking: { category: "Unclassified", title: "Walk" },
  paddling: { category: "Unclassified", title: "Paddle" },
  golf: { category: "Golf", title: "Golf" },
};

export function mapGarminSession(f: GarminFile): GarminActivity {
  const s = f.session;
  const sport = (s.sport ?? "").toLowerCase();
  const sub = (s.sub_sport ?? "").toLowerCase();
  const base = SPORT[sport] ?? { category: "Unclassified" as AnyCategory, title: sport ? sport[0].toUpperCase() + sport.slice(1) : "Activity" };
  let title = base.title;
  let category = base.category;
  if (sport === "swimming" && sub === "open_water") title = "Open water swim";
  if (sport === "cycling" && /indoor|spin|virtual/.test(sub)) title = "Indoor ride";
  if (sport === "running" && sub === "treadmill") title = "Treadmill run";
  if (sport === "training" && sub && sub !== "strength_training") {
    if (/yoga|pilates|flexibility/.test(sub)) { category = "Mobility"; title = sub === "yoga" ? "Yoga" : "Mobility"; }
    else title = "Training";
  }

  const dist = pos(s.total_distance);
  const elapsed = pos(s.total_elapsed_time);
  const timer = pos(s.total_timer_time);
  const speed = pos(s.enhanced_avg_speed) ?? pos(s.avg_speed);
  const maxSpeed = pos(s.enhanced_max_speed) ?? pos(s.max_speed);
  let m: Record<string, unknown> = {};
  let swimSet: GarminActivity["swimSet"] = null;

  if (category === "Running") {
    m = {
      environment: sub === "treadmill" ? "treadmill" : sub === "trail" ? "trail" : sub === "track" ? "track" : "outdoor",
      distance_m: r1(dist),
      elevation_gain_m: r1(pos(s.total_ascent)),
      // FIT run cadence is strides per minute; steps per minute is double.
      avg_cadence_spm: pos(s.avg_cadence) != null ? Math.round(s.avg_cadence! * 2) : undefined,
      avg_hr: hr(s.avg_heart_rate),
      max_hr: hr(s.max_heart_rate),
    };
  } else if (category === "Cycling") {
    m = {
      environment: title === "Indoor ride" ? "indoor" : "outdoor",
      distance_m: r1(dist),
      avg_speed_mps: r1(speed),
      max_speed_mps: r1(maxSpeed),
      elevation_gain_m: r1(pos(s.total_ascent)),
      avg_power_w: r1(pos(s.avg_power)),
      max_power_w: r1(pos(s.max_power)),
      avg_cadence_rpm: r1(pos(s.avg_cadence)),
      avg_hr: hr(s.avg_heart_rate),
      max_hr: hr(s.max_heart_rate),
    };
  } else if (category === "Golf") {
    // Garmin golf activities carry time and distance walked; the scorecard is a separate export.
    m = { distance_walked_m: r1(dist) };
  } else if (category === "Swimming") {
    const pool = pos(s.pool_length);
    const yards = (s.pool_length_unit ?? "").toLowerCase() === "statute";
    const poolInUnit = pool == null ? undefined : yards ? Math.round((pool / 0.9144) * 10) / 10 : Math.round(pool * 10) / 10;
    m = {
      pool_length: poolInUnit,
      pool_unit: pool == null ? undefined : yards ? "yd" : "m",
      total_distance_m: r1(dist),
      moving_time_s: timer != null ? Math.round(timer) : undefined,
      avg_hr: hr(s.avg_heart_rate),
      max_hr: hr(s.max_heart_rate),
    };
    if (dist != null) swimSet = { exercise: title, distance_m: r1(dist)!, duration_seconds: timer != null ? Math.round(timer) : null, pool_unit: yards ? "yd" : "m" };
  }

  const garmin = clean({
    activity_id: garminActivityId(f.file),
    sport: s.sport ?? undefined,
    sub_sport: s.sub_sport ?? undefined,
    device: f.device ?? undefined,
    calories: pos(s.total_calories),
    distance_m: category === "Unclassified" ? r1(dist) : undefined,
    moving_time_s: timer != null && category !== "Swimming" ? Math.round(timer) : undefined,
  });

  return {
    external_id: garminActivityId(f.file),
    category,
    title,
    started_at: new Date(s.start_time).toISOString(),
    duration_seconds: elapsed != null ? Math.round(elapsed) : timer != null ? Math.round(timer) : null,
    metrics: { ...clean(m), garmin },
    swimSet,
  };
}

/** Gap between one activity ending and the next starting that still counts as the same visit. */
export const VISIT_GAP_S = 30 * 60;

/**
 * Group back-to-back activities into visits (e.g. strength then an indoor ride), like the
 * Fitbod import's activity_group. Returns, per file, the activity id of the visit's first activity.
 */
export function garminVisits(files: GarminFile[]): Map<string, string> {
  const sorted = [...files].sort((a, b) => a.session.start_time.localeCompare(b.session.start_time));
  const out = new Map<string, string>();
  let lead: string | null = null;
  let end = -Infinity;
  for (const f of sorted) {
    const start = Date.parse(f.session.start_time);
    const len = (pos(f.session.total_elapsed_time) ?? pos(f.session.total_timer_time) ?? 0) * 1000;
    if (lead == null || start - end > VISIT_GAP_S * 1000) { lead = garminActivityId(f.file); end = start + len; }
    else end = Math.max(end, start + len);
    out.set(f.file, lead);
  }
  return out;
}
