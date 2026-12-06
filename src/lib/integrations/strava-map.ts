import type { AnyCategory } from "@/lib/activities/categories";

/** The subset of Strava's DetailedActivity/SummaryActivity we use. */
export interface StravaActivity {
  id: number;
  name?: string;
  sport_type?: string;
  type?: string;
  start_date: string;
  elapsed_time?: number;
  moving_time?: number;
  distance?: number;
  total_elevation_gain?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_speed?: number;
  max_speed?: number;
  average_watts?: number;
  max_watts?: number;
  average_cadence?: number;
  trainer?: boolean;
  manual?: boolean;
  device_name?: string;
}

const RUN = new Set(["Run", "TrailRun", "VirtualRun"]);
const RIDE = new Set(["Ride", "VirtualRide", "EBikeRide", "GravelRide", "MountainBikeRide", "EMountainBikeRide", "Velomobile", "Handcycle"]);
const STRENGTH = new Set(["WeightTraining", "Crossfit", "HighIntensityIntervalTraining"]);
const MOBILITY = new Set(["Yoga", "Pilates"]);

/** Strava sport → app category. Anything else is kept as Unclassified (imports only). */
export function sportToCategory(a: Pick<StravaActivity, "sport_type" | "type">): AnyCategory {
  const s = a.sport_type ?? a.type ?? "";
  if (RUN.has(s)) return "Running";
  if (RIDE.has(s)) return "Cycling";
  if (s === "Swim") return "Swimming";
  if (STRENGTH.has(s)) return "Strength";
  if (MOBILITY.has(s)) return "Mobility";
  if (s === "Golf") return "Golf";
  return "Unclassified";
}

/** Positive finite number or undefined (0 from Strava means "not measured"). */
const pos = (v: number | undefined | null) => (v != null && Number.isFinite(v) && v > 0 ? v : undefined);
const hr = (v: number | undefined) => {
  const x = pos(v);
  return x != null && x >= 20 && x <= 250 ? Math.round(x) : undefined;
};
const r1 = (v: number | undefined) => (v == null ? undefined : Math.round(v * 10) / 10);

function clean(o: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}

export interface MappedActivity {
  category: AnyCategory;
  title: string;
  started_at: string;
  duration_seconds: number | null;
  /** Category-specific metrics (validated keys only) + strava link. */
  metrics: Record<string, unknown>;
  external_id: string;
}

export function stravaLink(a: StravaActivity) {
  return clean({
    id: String(a.id),
    sport_type: a.sport_type ?? a.type,
    name: a.name,
    device: a.device_name,
    manual: a.manual || undefined,
  });
}

export function mapStravaActivity(a: StravaActivity): MappedActivity {
  const category = sportToCategory(a);
  const virtual = /^Virtual/.test(a.sport_type ?? "");
  let m: Record<string, unknown> = {};
  if (category === "Running") {
    m = {
      environment: a.sport_type === "TrailRun" ? "trail" : a.trainer || virtual ? "treadmill" : "outdoor",
      distance_m: r1(pos(a.distance)),
      elevation_gain_m: r1(pos(a.total_elevation_gain)),
      // Strava reports run cadence per leg; steps per minute is double.
      avg_cadence_spm: pos(a.average_cadence) != null ? Math.round(a.average_cadence! * 2) : undefined,
      avg_hr: hr(a.average_heartrate),
      max_hr: hr(a.max_heartrate),
    };
  } else if (category === "Cycling") {
    m = {
      environment: a.trainer || virtual ? "indoor" : "outdoor",
      distance_m: r1(pos(a.distance)),
      avg_speed_mps: r1(pos(a.average_speed)),
      max_speed_mps: r1(pos(a.max_speed)),
      elevation_gain_m: r1(pos(a.total_elevation_gain)),
      avg_power_w: r1(pos(a.average_watts)),
      max_power_w: r1(pos(a.max_watts)),
      avg_cadence_rpm: r1(pos(a.average_cadence)),
      avg_hr: hr(a.average_heartrate),
      max_hr: hr(a.max_heartrate),
    };
  } else if (category === "Swimming") {
    m = {
      total_distance_m: r1(pos(a.distance)),
      moving_time_s: pos(a.moving_time),
      avg_hr: hr(a.average_heartrate),
      max_hr: hr(a.max_heartrate),
    };
  }
  const dur = pos(a.elapsed_time) ?? pos(a.moving_time);
  return {
    category,
    title: (a.name ?? "").trim().slice(0, 200) || category,
    started_at: new Date(a.start_date).toISOString(),
    duration_seconds: dur != null ? Math.round(dur) : null,
    metrics: { ...clean(m), strava: stravaLink(a) },
    external_id: String(a.id),
  };
}

export interface ExistingActivity {
  id: string;
  category: string;
  started_at: string;
  duration_seconds: number | null;
  metrics: Record<string, unknown> | null;
  source?: string | null;
}

/** Window within which an existing (imported or manual) activity is treated as the same session. */
export const DEDUPE_WINDOW_MS = 15 * 60 * 1000;

/**
 * An existing non-Strava activity of the same category that started within 15 minutes,
 * not already linked to a different Strava activity. Closest start wins.
 */
export function findDuplicate(m: MappedActivity, existing: ExistingActivity[]): ExistingActivity | null {
  const t = Date.parse(m.started_at);
  let best: ExistingActivity | null = null;
  let bestD = Infinity;
  for (const e of existing) {
    if (e.source === "strava" || e.category !== m.category) continue;
    const linked = (e.metrics?.strava as { id?: string } | undefined)?.id;
    if (linked && linked !== m.external_id) continue;
    const d = Math.abs(Date.parse(e.started_at) - t);
    if (d <= DEDUPE_WINDOW_MS && d < bestD) { best = e; bestD = d; }
  }
  return best;
}

/** Enrich an existing activity: never overwrite what the user already has, only fill gaps. */
export function mergeIntoExisting(e: ExistingActivity, m: MappedActivity): { duration_seconds: number | null; metrics: Record<string, unknown> } {
  const base = e.metrics ?? {};
  const merged: Record<string, unknown> = { ...m.metrics };
  for (const [k, v] of Object.entries(base)) if (v !== null && v !== undefined && k !== "strava") merged[k] = v;
  merged.strava = m.metrics.strava;
  return { duration_seconds: e.duration_seconds ?? m.duration_seconds, metrics: merged };
}
