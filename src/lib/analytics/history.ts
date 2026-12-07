import type { AnyCategory } from "@/lib/activities/categories";
import { localDateKey } from "@/lib/dates";
import { setDistanceM } from "./summary";
import type { ActivityRow } from "@/lib/workout/types";

/** Minimal per-set timing info needed to estimate session time. */
export interface SetTiming {
  activity_id: string;
  duration_seconds: number | null;
  /** Optional: lets yearly totals fall back to set distances when the activity has none. */
  distance_m?: number | null;
  reps?: number | null;
}

/** Seconds assumed per non-timed set (work + typical rest) when no duration was recorded. */
export const SECONDS_PER_SET = 120;
/** Cap on an estimated activity, so a huge logged session can't skew totals. */
export const MAX_ESTIMATE_S = 3 * 3600;

export interface TimeEstimate {
  seconds: number;
  /** true when derived from sets rather than a recorded duration. */
  estimated: boolean;
}

/**
 * Recorded duration when present; otherwise timed sets + SECONDS_PER_SET per non-timed set.
 * Returns null when nothing is known (never 0 for unknown).
 */
export function activitySeconds(a: ActivityRow, sets: SetTiming[] | undefined): TimeEstimate | null {
  if (a.duration_seconds != null && a.duration_seconds > 0) return { seconds: a.duration_seconds, estimated: false };
  if (!sets?.length) return null;
  let s = 0;
  for (const x of sets) s += x.duration_seconds != null && x.duration_seconds > 0 ? x.duration_seconds : SECONDS_PER_SET;
  return { seconds: Math.min(s, MAX_ESTIMATE_S), estimated: true };
}

/** One visit to the gym/pool/etc. Imported multi-category visits share metrics.activity_group. */
export function visitKey(a: ActivityRow): string {
  const g = a.metrics?.activity_group;
  return typeof g === "string" && g ? g : a.id;
}

export interface Bucket {
  key: string;
  sessions: number;
  /** Known hours (recorded + estimated). */
  hours: number;
  /** Portion of `hours` that is estimated. */
  estimatedHours: number;
  /** Activities with no time information at all. */
  unknownTime: number;
  activeDays: number;
}

export interface HistoryRollup {
  years: Bucket[];
  /** "YYYY-MM" -> bucket, every month that has data. */
  months: Map<string, Bucket>;
  /** "YYYY-MM-DD" -> { sessions, hours } */
  days: Map<string, { sessions: number; hours: number }>;
  /** year -> category -> { sessions, hours } */
  categories: Map<string, Map<AnyCategory, { sessions: number; hours: number }>>;
  firstDay: string | null;
}

interface Acc { visits: Set<string>; days: Set<string>; hours: number; est: number; unknown: number }
const acc = (): Acc => ({ visits: new Set(), days: new Set(), hours: 0, est: 0, unknown: 0 });
const toBucket = (key: string, a: Acc): Bucket => ({
  key, sessions: a.visits.size, hours: a.hours, estimatedHours: a.est, unknownTime: a.unknown, activeDays: a.days.size,
});

export function historyRollup(acts: ActivityRow[], setsByAct: Map<string, SetTiming[]>, tz: string): HistoryRollup {
  const years = new Map<string, Acc>();
  const months = new Map<string, Acc>();
  const days = new Map<string, { visits: Set<string>; hours: number }>();
  const cats = new Map<string, Map<AnyCategory, { visits: Set<string>; hours: number }>>();
  let firstDay: string | null = null;

  for (const a of acts) {
    if (!a.completed) continue;
    const day = localDateKey(a.started_at, tz);
    if (!firstDay || day < firstDay) firstDay = day;
    const y = day.slice(0, 4);
    const m = day.slice(0, 7);
    const v = visitKey(a);
    const t = activitySeconds(a, setsByAct.get(a.id));
    const h = t ? t.seconds / 3600 : 0;
    for (const [map, k] of [[years, y], [months, m]] as const) {
      const b = map.get(k) ?? map.set(k, acc()).get(k)!;
      b.visits.add(v);
      b.days.add(day);
      if (t) { b.hours += h; if (t.estimated) b.est += h; } else b.unknown++;
    }
    const d = days.get(day) ?? days.set(day, { visits: new Set(), hours: 0 }).get(day)!;
    d.visits.add(v);
    d.hours += h;
    const cy = cats.get(y) ?? cats.set(y, new Map()).get(y)!;
    const c = cy.get(a.category) ?? cy.set(a.category, { visits: new Set(), hours: 0 }).get(a.category)!;
    c.visits.add(v);
    c.hours += h;
  }

  return {
    years: [...years.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, a]) => toBucket(k, a)),
    months: new Map([...months.entries()].map(([k, a]) => [k, toBucket(k, a)])),
    days: new Map([...days.entries()].map(([k, d]) => [k, { sessions: d.visits.size, hours: d.hours }])),
    categories: new Map([...cats.entries()].map(([y, m]) => [y, new Map([...m.entries()].map(([c, x]) => [c, { sessions: x.visits.size, hours: x.hours }]))])),
    firstDay,
  };
}

/** The 12 months of a year, with empty buckets (sessions 0) for months without data. */
export function monthsOfYear(r: HistoryRollup, year: string): Bucket[] {
  return Array.from({ length: 12 }, (_, i) => {
    const k = `${year}-${String(i + 1).padStart(2, "0")}`;
    return r.months.get(k) ?? { key: k, sessions: 0, hours: 0, estimatedHours: 0, unknownTime: 0, activeDays: 0 };
  });
}

/** A yearly summary row (yearly_totals) from years without per-session records. */
export interface YearlyTotal {
  year: number;
  category: string;
  distance_m: number | null;
  duration_seconds: number | null;
}

export interface YearHours {
  key: string;
  /** Hours shown for the year. */
  hours: number;
  /** Hours from session records (null when there are none for that year). */
  recordedHours: number | null;
  /** Hours from the yearly log (null when there is no log for that year). */
  loggedHours: number | null;
  /** Which figure `hours` is: the session records or the yearly log. */
  from: "sessions" | "log";
  /** Sessions recorded that year (null when only the log exists). */
  sessions: number | null;
}

/**
 * Hours per year, combining session records with the yearly log. The log is the owner's
 * full-year total, so it is used when it is larger than what the session records add up to
 * (records can be incomplete, e.g. golf or rides not on the watch). Sessions are never invented.
 */
export function yearsWithLog(years: Bucket[], totals: YearlyTotal[]): YearHours[] {
  const logged = new Map<string, number>();
  for (const t of totals) {
    if (t.duration_seconds == null) continue;
    const k = String(t.year);
    logged.set(k, (logged.get(k) ?? 0) + t.duration_seconds / 3600);
  }
  const rec = new Map(years.map((y) => [y.key, y]));
  const keys = [...new Set([...rec.keys(), ...logged.keys()])].sort();
  return keys.map((k) => {
    const r = rec.get(k);
    const l = logged.get(k) ?? null;
    const recordedHours = r ? r.hours : null;
    const useLog = l != null && (recordedHours == null || l > recordedHours);
    return { key: k, hours: useLog ? l! : recordedHours ?? 0, recordedHours, loggedHours: l, from: useLog ? "log" : "sessions", sessions: r ? r.sessions : null };
  });
}

/** Categories the yearly log counts as "Strength": gym, mobility, sauna, steam and other cardio. */
export const LOG_STRENGTH_CATEGORIES: ReadonlySet<string> = new Set(["Strength", "Mobility", "Sauna", "Steam", "Unclassified"]);

export interface LogCell {
  distance_m: number | null;
  seconds: number | null;
}

export interface LogRow {
  year: number;
  /** "log": the owner's yearly totals; "sessions": added up from recorded activities. */
  from: "log" | "sessions";
  run: LogCell;
  bike: LogCell;
  swim: LogCell;
  strength: LogCell;
  golf: LogCell;
}

const LOG_COLUMN: Record<string, keyof Omit<LogRow, "year" | "from">> = {
  Running: "run",
  Cycling: "bike",
  Swimming: "swim",
  Golf: "golf",
};
const logColumn = (category: string) => LOG_COLUMN[category] ?? (LOG_STRENGTH_CATEGORIES.has(category) ? "strength" : null);
const emptyCell = (): LogCell => ({ distance_m: null, seconds: null });
const addTo = (cell: LogCell, key: keyof LogCell, v: number | null | undefined) => {
  if (v != null && Number.isFinite(v) && v > 0) cell[key] = (cell[key] ?? 0) + v;
};

/**
 * One row per year for the yearly log table, newest first. Years with yearly totals use them;
 * every other year with recorded activities is added up from those activities (recorded
 * duration, else the set-based estimate). Unknown distance or time stays null, never 0.
 */
export function yearlyLogRows(acts: ActivityRow[], setsByAct: Map<string, SetTiming[]>, tz: string, totals: YearlyTotal[]): LogRow[] {
  const rows = new Map<number, LogRow>();
  const row = (year: number, from: LogRow["from"]) =>
    rows.get(year) ?? rows.set(year, { year, from, run: emptyCell(), bike: emptyCell(), swim: emptyCell(), strength: emptyCell(), golf: emptyCell() }).get(year)!;
  for (const t of totals) {
    const col = logColumn(t.category);
    if (!col) continue;
    const r = row(t.year, "log");
    addTo(r[col], "distance_m", t.distance_m);
    addTo(r[col], "seconds", t.duration_seconds);
  }
  const logYears = new Set(rows.keys());
  for (const a of acts) {
    if (!a.completed) continue;
    const year = Number(localDateKey(a.started_at, tz).slice(0, 4));
    if (logYears.has(year)) continue;
    const col = logColumn(a.category);
    if (!col) continue;
    const r = row(year, "sessions");
    addTo(r[col], "seconds", activitySeconds(a, setsByAct.get(a.id))?.seconds);
    if (col !== "run" && col !== "bike" && col !== "swim") continue;
    const m = a.metrics ?? {};
    const dist = col === "swim" ? m.total_distance_m : m.distance_m;
    if (typeof dist === "number") addTo(r[col], "distance_m", dist);
    else for (const st of setsByAct.get(a.id) ?? []) addTo(r[col], "distance_m", setDistanceM({ distance_m: st.distance_m ?? null, reps: st.reps }));
  }
  return [...rows.values()].sort((a, b) => b.year - a.year);
}
