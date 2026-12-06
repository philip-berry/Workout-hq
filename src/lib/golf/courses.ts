/**
 * Golf courses and rounds: name matching, per-course stats, map links. Pure.
 * Rounds are Golf activities; a round belongs to a course when its metrics.course
 * matches the course name or one of its aliases after normalization.
 */
import type { ActivityRow } from "../workout/types";
import { localDateKey } from "../dates";

export interface GolfCourse {
  id: string;
  name: string;
  country: string;
  region: string | null;
  aliases: string[];
  notes?: string | null;
}

const STOP = new Set(["the", "golf", "club", "course", "country", "cc", "gc", "resort", "at", "and", "of"]);

/** "The Golf Club at the Highlands" and "The Highlands" both → "highlands". */
export function normalizeCourse(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .join(" ");
}

/** Index courses by normalized name and aliases; returns a lookup for a round's course text. */
export function courseMatcher(courses: GolfCourse[]): (courseText: string | null | undefined) => GolfCourse | null {
  const idx = new Map<string, GolfCourse>();
  for (const c of courses) for (const n of [c.name, ...c.aliases]) {
    const k = normalizeCourse(n);
    if (k && !idx.has(k)) idx.set(k, c);
  }
  return (text) => {
    if (!text) return null;
    return idx.get(normalizeCourse(text)) ?? null;
  };
}

export interface GolfRound {
  id: string;
  day: string;
  course: string | null;
  score: number | null;
  holes: number | null;
  par: number | null;
  sessionType: "round" | "range" | "practice" | null;
  seconds: number | null;
}

export function toRound(a: ActivityRow, tz: string): GolfRound {
  const m = a.metrics ?? {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const st = m.session_type;
  return {
    id: a.id,
    day: localDateKey(a.started_at, tz),
    course: typeof m.course === "string" ? m.course : null,
    score: num(m.score),
    holes: num(m.holes),
    par: num(m.par),
    sessionType: st === "round" || st === "range" || st === "practice" ? st : null,
    seconds: a.duration_seconds,
  };
}

/** A full 18-hole score (9-hole and partial rounds are not comparable). */
export const is18 = (r: GolfRound) => r.score != null && (r.holes === 18 || (r.holes == null && r.score >= 60));

export interface CourseStats {
  course: GolfCourse;
  /** Days played there (two nines on one day count once). */
  played: number;
  best18: number | null;
  last: string | null;
}

export interface GolfSummary {
  courses: CourseStats[];
  /** Course names from rounds that match no listed course, with how many days each. */
  unlisted: Array<{ name: string; played: number; last: string }>;
  rounds: number;
  avg18Recent: number | null;
  best18: GolfRound | null;
  roundsByYear: Array<{ year: string; rounds: number }>;
  scores18: GolfRound[];
}

export function golfSummary(courses: GolfCourse[], rounds: GolfRound[], recent = 10): GolfSummary {
  const match = courseMatcher(courses);
  const days = new Map<string, Set<string>>();
  const best = new Map<string, number>();
  const last = new Map<string, string>();
  const unlisted = new Map<string, { name: string; days: Set<string>; last: string }>();
  for (const r of rounds) {
    if (r.sessionType && r.sessionType !== "round") continue;
    const c = match(r.course);
    if (c) {
      (days.get(c.id) ?? days.set(c.id, new Set()).get(c.id)!).add(r.day);
      if (is18(r)) best.set(c.id, Math.min(best.get(c.id) ?? Infinity, r.score!));
      if (!last.has(c.id) || r.day > last.get(c.id)!) last.set(c.id, r.day);
    } else if (r.course) {
      const k = normalizeCourse(r.course);
      const u = unlisted.get(k) ?? unlisted.set(k, { name: r.course, days: new Set(), last: r.day }).get(k)!;
      u.days.add(r.day);
      if (r.day > u.last) { u.last = r.day; u.name = r.course; }
    }
  }
  const roundList = rounds.filter((r) => !r.sessionType || r.sessionType === "round");
  const roundDays = new Set(roundList.map((r) => r.day));
  const byYear = new Map<string, Set<string>>();
  for (const d of roundDays) (byYear.get(d.slice(0, 4)) ?? byYear.set(d.slice(0, 4), new Set()).get(d.slice(0, 4))!).add(d);
  const scores18 = roundList.filter(is18).sort((a, b) => a.day.localeCompare(b.day));
  const lastN = scores18.slice(-recent);
  return {
    courses: courses.map((c) => ({ course: c, played: days.get(c.id)?.size ?? 0, best18: best.get(c.id) ?? null, last: last.get(c.id) ?? null })),
    unlisted: [...unlisted.values()].map((u) => ({ name: u.name, played: u.days.size, last: u.last })).sort((a, b) => b.last.localeCompare(a.last)),
    rounds: roundDays.size,
    avg18Recent: lastN.length ? Math.round((lastN.reduce((s, r) => s + r.score!, 0) / lastN.length) * 10) / 10 : null,
    best18: scores18.reduce<GolfRound | null>((b, r) => (b == null || r.score! < b.score! ? r : b), null),
    roundsByYear: [...byYear.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([year, s]) => ({ year, rounds: s.size })),
    scores18,
  };
}

/** Group courses by country, then region, in alphabetical order. */
export function groupCourses<T extends { course: GolfCourse }>(rows: T[]): Array<{ country: string; regions: Array<{ region: string | null; rows: T[] }> }> {
  const out = new Map<string, Map<string, T[]>>();
  for (const r of rows) {
    const c = out.get(r.course.country) ?? out.set(r.course.country, new Map()).get(r.course.country)!;
    const k = r.course.region ?? "";
    (c.get(k) ?? c.set(k, []).get(k)!).push(r);
  }
  const cmp = (a: string, b: string) => a.localeCompare(b);
  return [...out.entries()].sort(([a], [b]) => cmp(a, b)).map(([country, regions]) => ({
    country,
    regions: [...regions.entries()].sort(([a], [b]) => cmp(a, b)).map(([region, rs]) => ({ region: region || null, rows: rs.sort((x, y) => cmp(x.course.name, y.course.name)) })),
  }));
}

/** Google Maps search link for a course (no API key needed). */
export function mapsSearchUrl(c: Pick<GolfCourse, "name" | "region" | "country">): string {
  const q = [c.name, c.region, c.country].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** Map id from a Google My Maps link (…/maps/d/…?mid=XYZ), its embed <iframe> code, or a bare id. */
export function myMapsId(input: string): string | null {
  let s = input.trim();
  const src = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(s);
  if (src) s = src[1].replace(/&amp;/g, "&");
  if (!s) return null;
  try {
    const u = new URL(s);
    if (!/(^|\.)google\.[a-z.]+$/.test(u.hostname) || !u.pathname.startsWith("/maps/d/")) return null;
    const mid = u.searchParams.get("mid");
    return mid && /^[\w-]{10,100}$/.test(mid) ? mid : null;
  } catch {
    return /^[\w-]{10,100}$/.test(s) ? s : null;
  }
}

export const myMapsEmbedUrl = (mid: string) => `https://www.google.com/maps/d/embed?mid=${encodeURIComponent(mid)}`;
export const myMapsViewUrl = (mid: string) => `https://www.google.com/maps/d/viewer?mid=${encodeURIComponent(mid)}`;
