import type { ActivityCategory } from "@/lib/activities/categories";
import { addDays, localDateKey } from "@/lib/dates";
import { displayToKg, M_PER_MILE, M_PER_YARD, type UnitPrefs } from "@/lib/units";
import type { BlockKind } from "@/lib/workout/types";

/**
 * Deterministic natural-language workout parser (no AI service, no network).
 * Shared by the in-app "Log from text" box and POST /api/v1/activities/from-text,
 * so the same text always produces the same workout.
 *
 *   today
 *   I did stairstepper 10 min 467 steps
 *   Bench press - 3x10 @ 135
 *   foam roller circuit - back, glutes, hamstrings, quads, calfs
 *   leg press machine 1 set at 270 25 reps
 */

export interface KnownExercise { name: string; count: number }

export interface ParsedSet {
  reps: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  distance_m: number | null;
}

export interface ParsedEntry {
  /** Original line (or list item) this came from. */
  source: string;
  /** Resolved exercise name. */
  name: string;
  /** How the name was resolved. */
  match: "exact" | "close" | "new";
  category: ActivityCategory;
  kind: BlockKind;
  sets: ParsedSet[];
  meta: Record<string, number | string>;
  notes: string | null;
}

export interface ParsedWorkout {
  date: string;
  /** Explicit local time if the text gave one ("at 6am"), as HH:MM. */
  time: string | null;
  entries: ParsedEntry[];
  /** Lines that could not be understood (kept so nothing is silently dropped). */
  unparsed: string[];
  warnings: string[];
}

export interface ParseOptions {
  now?: Date;
  timeZone: string;
  units: Pick<UnitPrefs, "weight" | "distance" | "swim">;
  known?: KnownExercise[];
}

// ------------------------------------------------------------------ helpers
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const num = (s: string) => Number(s.replace(/,/g, ""));
const titleCase = (s: string) =>
  s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bEz\b/g, "EZ").replace(/\bTrx\b/g, "TRX");

/** Words that are filler at the start of a line. */
const FILLER = /^(?:(?:and|then|also|plus|did|i did|i've done|i have done|completed|finished|workout:?)\s+)+/i;

/** Synonyms applied before matching (input and candidates). */
const SYNONYMS: Array<[RegExp, string]> = [
  [/\bstair ?stepper\b|\bstairmaster\b|\bstair master\b|\bstepmill\b/g, "stair stepper"],
  [/\bfoam roll(?:er|ing)?\b/g, "foam roll"],
  [/\bdb\b/g, "dumbbell"], [/\bbb\b/g, "barbell"], [/\bkb\b/g, "kettlebell"],
  [/\bohp\b/g, "overhead press"], [/\brdl\b/g, "romanian deadlift"],
  [/\bpull ?ups?\b/g, "pull up"], [/\bchin ?ups?\b/g, "chin up"], [/\bpush ?ups?\b/g, "push up"], [/\bsit ?ups?\b/g, "sit up"],
  [/\bcalfs\b|\bcalves\b/g, "calf"], [/\bquadriceps\b|\bquads\b/g, "quad"], [/\bhammies\b/g, "hamstring"], [/\bglutes\b/g, "glute"],
  [/\blats\b/g, "lat"], [/\babs\b/g, "ab"], [/\btris\b/g, "tricep"], [/\bbis\b/g, "bicep"],
  [/\bbiceps\b/g, "bicep"], [/\btriceps\b/g, "tricep"], [/\bhamstrings\b/g, "hamstring"],
  [/\bexercise\b/g, ""],
];
const STOP = new Set(["the", "a", "an", "of", "on", "with", "and", "my", "some", "circuit", "set", "sets"]);

export function normalizeName(s: string): string {
  let x = s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9 ]+/g, " ");
  for (const [re, to] of SYNONYMS) x = x.replace(re, to);
  return x
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 4 && w.endsWith("es") && !w.endsWith("ses") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ")
    .trim();
}

/** Clean up a typed name for display when it is new: "incline db press" -> "Incline Dumbbell Press". */
const DISPLAY: Array<[RegExp, string]> = [
  [/\bstair ?stepper\b|\bstair ?master\b|\bstepmill\b/gi, "stair stepper"], [/\bdb\b/gi, "dumbbell"], [/\bbb\b/gi, "barbell"],
  [/\bkb\b/gi, "kettlebell"], [/\bohp\b/gi, "overhead press"], [/\brdl\b/gi, "romanian deadlift"], [/\bfoam roll(?:er|ing)?\b/gi, "foam roll"],
  [/\bpull ?ups?\b/gi, "pull up"], [/\bpush ?ups?\b/gi, "push up"], [/\bsit ?ups?\b/gi, "sit up"], [/\bchin ?ups?\b/gi, "chin up"], [/\bcalfs\b/gi, "calves"],
];
const SINGULAR: Record<string, string> = { hamstrings: "hamstring", quads: "quad", calves: "calf", calfs: "calf", glutes: "glute", hips: "hip", shoulders: "shoulder", "hip flexors": "hip flexor" };
export function prettyName(raw: string): string {
  let x = raw.trim().replace(/\s+/g, " ");
  for (const [re, to] of DISPLAY) x = x.replace(re, to);
  const st = x.match(/^stretch(?:ed|ing|es)?\s+(?:my\s+|the\s+)?(.+)$/i);
  if (st) x = `${SINGULAR[st[1].toLowerCase()] ?? st[1]} stretch`;
  return titleCase(x);
}

interface Indexed { name: string; count: number; norm: string; tokens: Set<string> }

function indexKnown(known: KnownExercise[]): Indexed[] {
  return known.map((k) => {
    const norm = normalizeName(k.name);
    return { ...k, norm, tokens: new Set(norm.split(" ").filter(Boolean)) };
  });
}

/** Resolve a typed name to the user's own exercise names when possible. */
export function resolveName(typed: string, idx: Indexed[]): { name: string; match: ParsedEntry["match"] } {
  const raw = prettyName(typed);
  const norm = normalizeName(raw);
  if (!norm) return { name: raw, match: "new" };
  const tokens = new Set(norm.split(" "));
  const exact = idx.filter((k) => k.norm === norm).sort((a, b) => b.count - a.count)[0];
  if (exact) return { name: exact.name, match: "exact" };
  // Candidate contains every typed word (e.g. "leg press machine" -> "Machine Leg Press",
  // "bench press" -> the user's most-used bench variant). Prefer most used, then shortest.
  const sup = idx
    .filter((k) => [...tokens].every((t) => k.tokens.has(t)))
    .sort((a, b) => b.count - a.count || a.tokens.size - b.tokens.size)[0];
  if (sup && sup.tokens.size - tokens.size <= 2) return { name: sup.name, match: "close" };
  // Typed words contain the candidate's words ("machine bench press" -> "Bench Press").
  const sub = idx
    .filter((k) => k.tokens.size >= 2 && [...k.tokens].every((t) => tokens.has(t)))
    .sort((a, b) => b.tokens.size - a.tokens.size || b.count - a.count)[0];
  if (sub) return { name: sub.name, match: "close" };
  return { name: raw, match: "new" };
}

// ------------------------------------------------------------------ dates
function parseDatePhrase(s: string, today: string): { date: string; time: string | null; rest: string } | null {
  let x = s.trim();
  let date: string | null = null;
  let m: RegExpMatchArray | null;
  const lower = x.toLowerCase();
  if ((m = lower.match(/^(today|tonight|this (?:morning|afternoon|evening))\b/))) { date = today; x = x.slice(m[0].length); }
  else if ((m = lower.match(/^(yesterday|last night)\b/))) { date = addDays(today, -1); x = x.slice(m[0].length); }
  else if ((m = lower.match(/^(?:last |on )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/))) {
    const want = WEEKDAYS.findIndex((d) => d.startsWith(m![1].slice(0, 3)));
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
    date = addDays(today, -((dow - want + 7) % 7)); // most recent such day (today if it matches)
    x = x.slice(m[0].length);
  } else if ((m = lower.match(/^(\d{4})-(\d{2})-(\d{2})\b/))) { date = `${m[1]}-${m[2]}-${m[3]}`; x = x.slice(m[0].length); }
  else if ((m = lower.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : today.slice(0, 4);
    date = `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    if (!m[3] && date > today) date = `${Number(y) - 1}${date.slice(4)}`;
    x = x.slice(m[0].length);
  } else if ((m = lower.match(/^(?:on )?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?\b/))) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3)) + 1;
    const y = m[3] ?? today.slice(0, 4);
    date = `${y}-${String(mo).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    if (!m[3] && date > today) date = `${Number(y) - 1}${date.slice(4)}`;
    x = x.slice(m[0].length);
  }
  let time: string | null = null;
  const tm = x.match(/^\s*(?:at|@|around)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)\b/i) ?? x.match(/^\s*(?:at|@|around)\s*(\d{1,2}):(\d{2})\b/i);
  if (tm && (date || /am|pm/i.test(tm[0]))) {
    let h = Number(tm[1]);
    const ap = tm[3]?.toLowerCase().replace(/\./g, "");
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    if (h <= 23) time = `${String(h).padStart(2, "0")}:${tm[2] ?? "00"}`;
    x = x.slice(tm[0].length);
  }
  if (!date && !time) return null;
  return { date: date ?? today, time, rest: x.replace(/^[\s:,\-–—]+/, "") };
}

// ------------------------------------------------------------------ classification
const MOBILITY_RE = /foam roll|stretch|yoga|mobility|pose\b|cat cow|pigeon|child'?s pose|downward dog|hip flow|lacrosse ball|massage gun/i;
const GYM_CARDIO_RE = /stair|stepper|elliptical|rower|rowing machine|\browing\b|treadmill walk|walking|incline walk|air ?bike|assault bike|ski ?erg|jump rope|arc trainer/i;
const RUN_RE = /\b(run|ran|running|jog|jogged|jogging|treadmill run|sprints?)\b/i;
const RIDE_RE = /\b(bike|biked|biking|cycle|cycled|cycling|spin|peloton|ride|rode)\b/i;
const SWIM_RE = /\b(swim|swam|swimming|laps)\b/i;

function categorize(name: string): { category: ActivityCategory; gymCardio: boolean } {
  if (MOBILITY_RE.test(name)) return { category: "Mobility", gymCardio: false };
  if (/\bsauna\b/i.test(name)) return { category: "Sauna", gymCardio: false };
  if (/\bsteam\b/i.test(name)) return { category: "Steam", gymCardio: false };
  if (/\bgolf|driving range|putting\b/i.test(name)) return { category: "Golf", gymCardio: false };
  if (GYM_CARDIO_RE.test(name) && !/air ?bike|assault bike/i.test(name) && !RUN_RE.test(name)) return { category: "Strength", gymCardio: true };
  if (SWIM_RE.test(name)) return { category: "Swimming", gymCardio: false };
  if (RUN_RE.test(name)) return { category: "Running", gymCardio: false };
  if (RIDE_RE.test(name) || /air ?bike|assault bike/i.test(name)) return { category: "Cycling", gymCardio: false };
  return { category: "Strength", gymCardio: false };
}

// ------------------------------------------------------------------ quantities
interface SetGroup {
  distanceM?: number | null;
  sets: number | null;
  reps: number | null;
  repsList: number[] | null;
  weights: number[] | null;
  weightUnit: "lb" | "kg" | null;
  durationS: number | null;
}

interface Quantities {
  groups: SetGroup[];
  bodyweight: boolean;
  durationS: number | null;
  distanceM: number | null;
  meta: Record<string, number | string>;
  rest: string;
}

const W_UNIT = String.raw`(lbs?|pounds?|#|kgs?|kilos?|kilograms?)`;

function unitOf(u: string | undefined): "lb" | "kg" | null {
  if (!u) return null;
  return /^k/i.test(u) ? "kg" : "lb";
}

function extract(text: string, units: ParseOptions["units"], categoryHint: ActivityCategory): Quantities {
  let s = ` ${text} `;
  const q: Quantities = { groups: [], bodyweight: false, durationS: null, distanceM: null, meta: {}, rest: "" };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = s.match(re);
    if (m) { fn(m); s = s.replace(m[0], " "); return true; }
    return false;
  };
  const weightList = (w: string) => w.split(/[\/,]/).map((x) => x.trim().replace(/s$/i, "")).filter(Boolean).map(Number).filter((n) => Number.isFinite(n) && n >= 0);

  // extras first, so their numbers are not mistaken for sets/reps
  take(/(\d[\d,]*)\s*steps?\b/i, (m) => (q.meta.steps = num(m[1])));
  take(/(\d+)\s*(?:floors?|flights?)\b/i, (m) => (q.meta.floors = num(m[1])));
  take(/(\d[\d,]*)\s*(?:kcal|cals?|calories)\b/i, (m) => (q.meta.calories = num(m[1])));
  take(/\blevel\s*(\d+)\b|\bl(\d+)\b/i, (m) => (q.meta.level = num(m[1] ?? m[2])));
  take(/\b(?:avg|average)\s*(?:hr|heart rate)\s*(\d{2,3})\b|\b(\d{2,3})\s*(?:bpm)\b/i, (m) => (q.meta.avg_hr = num(m[1] ?? m[2])));
  take(/\bincline\s*(\d+(?:\.\d+)?)\s*%?/i, (m) => (q.meta.incline_pct = num(m[1])));
  take(/\b(\d{2,3})\s*°?\s*(f|c)\b(?!\w)/i, (m) => { q.meta.temperature = num(m[1]); q.meta.temperature_unit = m[2].toUpperCase(); });

  if (/\b(bodyweight|body weight|bw)\b/i.test(s)) { q.bodyweight = true; s = s.replace(/\b(bodyweight|body weight|bw)\b/gi, " "); }

  const groups: SetGroup[] = [];
  for (let i = 0; i < 8; i++) {
    const g: SetGroup = { sets: null, reps: null, repsList: null, weights: null, weightUnit: null, durationS: null };
    const hit =
      // sets x duration  (plank 3x60s, 3 x 1 min)
      take(/(\d+)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(seconds?|secs?|sec|s|minutes?|mins?|min)\b/i, (m) => {
        g.sets = num(m[1]);
        g.durationS = Math.round(num(m[2]) * (/^m/i.test(m[3]) ? 60 : 1));
      }) ||
      // sets x distance  (farmers walk 3x40 yds, sled push 4 x 20m)
      take(/(\d+)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(yds?|yards?|meters?|metres?|m|ft|feet)\b/i, (m) => {
        g.sets = num(m[1]);
        const v = num(m[2]);
        g.distanceM = /^y/i.test(m[3]) ? v * M_PER_YARD : /^f/i.test(m[3]) ? v * 0.3048 : v;
      }) ||
      // sets x reps x weight  (3x10x135)
      take(new RegExp(String.raw`(\d+)\s*[x×*]\s*(\d+)\s*[x×*]\s*(\d+(?:\.\d+)?)s?\s*${W_UNIT}?`, "i"), (m) => {
        g.sets = num(m[1]); g.reps = num(m[2]); g.weights = [num(m[3])]; g.weightUnit = unitOf(m[4]);
      }) ||
      // sets x reps [@ weight[/weight...]]  (3x10 @ 135, 4 x 8 at 135/145/155 lbs, 3 sets of 10 at 135, 3x10 at 50s)
      take(new RegExp(String.raw`(\d+)\s*(?:[x×*]|sets?\s*(?:of|x)?)\s*(\d+(?:\s*[,/]\s*\d+(?![\d.]*\s*[x×*]))*)\s*(?:reps?)?(?:\s*(?:@|at|with|w/|of)\s*\+?\s*(\d+(?:\.\d+)?s?(?:\s*[,/]\s*\d+(?:\.\d+)?s?)*)\s*${W_UNIT}?)?`, "i"), (m) => {
        const a = num(m[1]);
        const repsParts = m[2].split(/[,/]/).map((x) => num(x.trim()));
        // "135x10" with no @ means weight x reps (one set), not 135 sets
        if (!m[3] && repsParts.length === 1 && a > 15 && !/sets?/i.test(m[0])) {
          g.sets = 1; g.reps = repsParts[0]; g.weights = [a];
          return;
        }
        g.sets = a;
        if (repsParts.length > 1) g.repsList = repsParts; else g.reps = repsParts[0];
        if (m[3]) g.weights = weightList(m[3]);
        g.weightUnit = unitOf(m[4]);
      }) ||
      // N set(s) at W [unit] [for] R reps   (1 set at 270 25 reps)
      take(new RegExp(String.raw`(\d+)\s*sets?\s*(?:@|at|of|with)?\s*(\d+(?:\.\d+)?)s?\s*${W_UNIT}?\s*(?:for|x|,)?\s*(\d+)\s*reps?`, "i"), (m) => {
        g.sets = num(m[1]); g.weights = [num(m[2])]; g.weightUnit = unitOf(m[3]); g.reps = num(m[4]);
      }) ||
      // R reps [x N sets] [@ W]
      take(new RegExp(String.raw`(\d+)\s*reps?(?:\s*[x×]\s*(\d+)\s*sets?)?(?:\s*(?:@|at|with)\s*(\d+(?:\.\d+)?)s?\s*${W_UNIT}?)?`, "i"), (m) => {
        g.reps = num(m[1]); g.sets = m[2] ? num(m[2]) : 1; if (m[3]) { g.weights = [num(m[3])]; g.weightUnit = unitOf(m[4]); }
      });
    if (!hit) break;
    groups.push(g);
  }

  // standalone weight ("@ 135", "at 50 lbs", "135 lbs") applies to the first group
  if (!groups.some((g) => g.weights)) {
    let w: number | null = null, u: "lb" | "kg" | null = null;
    const atWeight = take(new RegExp(String.raw`(?:@|\bat\b|\bwith\b)\s*\+?\s*(\d+(?:\.\d+)?)s?\s*${W_UNIT}?`, "i"), (m) => { w = num(m[1]); u = unitOf(m[2]); });
    if (!atWeight) take(new RegExp(String.raw`(\d+(?:\.\d+)?)\s*${W_UNIT}`, "i"), (m) => { w = num(m[1]); u = unitOf(m[2]); });
    if (w != null) {
      if (groups[0]) { groups[0].weights = [w]; groups[0].weightUnit = u; }
      else groups.push({ sets: null, reps: null, repsList: null, weights: [w], weightUnit: u, durationS: null });
    }
  }
  if (!groups.length) take(/(\d+)\s*sets?\b/i, (m) => groups.push({ sets: num(m[1]), reps: null, repsList: null, weights: null, weightUnit: null, durationS: null }));
  // a unit written once applies to all groups ("3x12 @ 185 lbs, then 1x20 @ 135")
  const firstUnit = groups.find((g) => g.weightUnit)?.weightUnit ?? null;
  for (const g of groups) g.weightUnit ??= firstUnit;
  q.groups = groups;

  // durations
  let dur = 0, hasDur = false;
  take(/(\d{1,2}):(\d{2}):(\d{2})/, (m) => { dur += num(m[1]) * 3600 + num(m[2]) * 60 + num(m[3]); hasDur = true; });
  if (!hasDur) take(/(\d{1,3}):(\d{2})(?!\s*(?:am|pm))/i, (m) => { dur += num(m[1]) * 60 + num(m[2]); hasDur = true; });
  take(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i, (m) => { dur += num(m[1]) * 3600; hasDur = true; });
  take(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|min)\b/i, (m) => { dur += num(m[1]) * 60; hasDur = true; });
  take(/(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|sec|s)\b/i, (m) => { dur += num(m[1]); hasDur = true; });

  // distances
  const swimDefault = units.swim === "m" ? 1 : M_PER_YARD;
  take(/(\d+(?:\.\d+)?)\s*(miles?|mi|km|kilometers?|kilometres?|k|yards?|yds?|yd|meters?|metres?|m)\b/i, (m) => {
    const v = num(m[1]);
    const u = m[2].toLowerCase();
    if (/^mi/.test(u)) q.distanceM = v * M_PER_MILE;
    else if (/^k/.test(u)) q.distanceM = v * 1000;
    else if (/^y/.test(u)) q.distanceM = v * M_PER_YARD;
    else if (u === "m" && v < 50 && categoryHint !== "Swimming") { dur += v * 60; hasDur = true; } // "10m" = minutes
    else q.distanceM = v;
  });
  if (q.distanceM == null && categoryHint === "Swimming") {
    take(/(\d+)\s*laps?\b/i, (m) => { q.meta.laps = num(m[1]); });
    take(/\b(\d{3,5})\b/, (m) => { q.distanceM = num(m[1]) * swimDefault; });
  }
  if (q.distanceM == null && (categoryHint === "Running" || categoryHint === "Cycling")) {
    take(/\b(\d+(?:\.\d+)?)\b(?=\s*$)/, (m) => { const v = num(m[1]); if (v < 200) q.distanceM = units.distance === "km" ? v * 1000 : v * M_PER_MILE; });
  }
  if (hasDur) q.durationS = Math.round(dur);
  q.rest = s.replace(/\s+/g, " ").trim();
  return q;
}

/** Expand "foam roller circuit - back, glutes, hamstrings" into one entry per area. */
function expandList(line: string): Array<{ base: string; item: string | null }> {
  const m = line.match(/^([^,\d:–—-]+?)\s*(?:[-–—:(]|\bcircuit\b)\s*([a-z][a-z\s]*(?:,\s*(?:and\s+)?[a-z][a-z\s]*)+)\)?\s*$/i);
  if (!m) return [{ base: line, item: null }];
  const items = m[2].split(/,|\band\b/i).map((x) => x.trim()).filter(Boolean);
  if (items.length < 2 || items.some((x) => x.split(" ").length > 3)) return [{ base: line, item: null }];
  return items.map((item) => ({ base: m[1].replace(/\bcircuit\b/i, "").trim(), item }));
}

const AREA_WORD: Record<string, string> = { back: "Back", glute: "Glutes", hamstring: "Hamstrings", quad: "Quadriceps", calf: "Calves", it: "IT Band", lat: "Lats", chest: "Chest", hip: "Hips", shoulder: "Shoulders", adductor: "Adductors", neck: "Neck" };

// ------------------------------------------------------------------ main
export function parseWorkoutText(text: string, opts: ParseOptions): ParsedWorkout {
  const now = opts.now ?? new Date();
  const today = localDateKey(now, opts.timeZone);
  const idx = indexKnown(opts.known ?? []);
  const out: ParsedWorkout = { date: today, time: null, entries: [], unparsed: [], warnings: [] };

  const lines = text
    .split(/\r?\n|;/)
    .map((l) => l.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);

  for (let raw of lines) {
    raw = raw.replace(FILLER, "").trim();
    const d = parseDatePhrase(raw, today);
    if (d) {
      out.date = d.date;
      if (d.time) out.time = d.time;
      raw = d.rest.replace(FILLER, "").trim();
      if (!raw) continue;
    }
    for (const { base, item } of expandList(raw)) {
      const full = item ? `${base} ${item}` : base;
      // split name from the numbers: name is the text before the first quantity
      const nameEnd = full.search(/\s[-–—:]\s|\s?\d|\s@|\s(?:for|at)\s+\d/);
      let rawName = (nameEnd > 0 ? full.slice(0, nameEnd) : full).replace(/[,\-–—:]+$/, "").trim();
      const { category, gymCardio } = categorize(rawName || full);
      const q = extract(nameEnd > 0 ? full.slice(nameEnd) : "", opts.units, category);
      if (!rawName) { out.unparsed.push(raw); continue; }

      // mobility areas get a readable, matchable name: "Foam Roll Glutes"
      if (item && category === "Mobility") {
        const area = normalizeName(item);
        const pretty = AREA_WORD[area] ?? titleCase(item);
        const baseNorm = normalizeName(base);
        rawName = baseNorm.includes("foam roll") ? `Foam Roll ${pretty}` : `${titleCase(base.replace(/\bcircuit\b/i, "").trim())} ${pretty}`;
      }
      // "ran 3 miles" / "swam 1000 yd": name the block after the sport, as in imported history
      const verbOnly = /^(?:went (?:for a )?|did (?:a )?)?(run|ran|running|jog|jogged|jogging|swim|swam|swimming|bike|biked|biking|cycle|cycled|cycling|ride|rode|spin|peloton|laps)$/i.test(rawName.trim());
      if (verbOnly && (category === "Running" || category === "Cycling" || category === "Swimming")) rawName = category;
      const resolved = resolveName(rawName, idx);
      const toKg = (w: number, u: "lb" | "kg" | null) => Math.round(displayToKg(w, u ?? opts.units.weight) * 100) / 100;
      const anyWeight = q.groups.some((g) => g.weights);
      const groupDur = q.groups.some((g) => g.durationS != null);

      let kind: BlockKind;
      if (category === "Mobility") kind = "mobility";
      else if (category === "Swimming") kind = "swim";
      else if (category === "Running" || category === "Cycling") kind = "interval";
      else if (category === "Sauna" || category === "Steam") kind = "round";
      else if (gymCardio || ((q.durationS != null || groupDur) && !q.groups.some((g) => g.reps != null || g.repsList) && !anyWeight)) kind = "timed";
      else if (anyWeight && !q.bodyweight) kind = "weighted";
      else kind = "bodyweight";

      const groups = q.groups.length ? q.groups : [{ sets: null, reps: null, repsList: null, weights: null, weightUnit: null, durationS: null }];
      const sets: ParsedSet[] = [];
      for (const g of groups) {
        const n = Math.max(1, Math.min(50, g.repsList?.length ?? g.sets ?? 1));
        if (g.weights && g.weights.length > 1 && g.weights.length !== n) out.warnings.push(`${rawName}: ${g.weights.length} weights for ${n} sets; the last weight was repeated.`);
        for (let i = 0; i < n; i++) {
          const w = g.weights ? g.weights[Math.min(i, g.weights.length - 1)] : null;
          sets.push({
            reps: g.repsList ? g.repsList[i] ?? null : g.reps,
            weight_kg: w != null && kind !== "timed" ? toKg(w, g.weightUnit) : null,
            duration_seconds: g.durationS,
            distance_m: g.distanceM != null ? Math.round(g.distanceM * 10) / 10 : null,
          });
        }
      }
      // A single duration/distance written for the whole entry belongs to its first set.
      if (q.durationS != null && sets.every((x) => x.duration_seconds == null)) sets[0].duration_seconds = q.durationS;
      if (q.distanceM != null) sets[0].distance_m = Math.round(q.distanceM * 10) / 10;
      const meta: Record<string, number | string> = { ...q.meta };
      if (item && category === "Mobility") meta.area = AREA_WORD[normalizeName(item)] ?? titleCase(item);
      const noteParts: string[] = [];
      if (meta.steps != null) noteParts.push(`${meta.steps} steps`);
      if (meta.floors != null) noteParts.push(`${meta.floors} floors`);
      if (meta.calories != null) noteParts.push(`${meta.calories} cal`);
      if (meta.level != null) noteParts.push(`level ${meta.level}`);
      const leftover = q.rest.replace(/\b(reps?|sets?|at|for|of|and|then|with|on|the|x|total)\b/gi, " ").replace(/[^a-z0-9%.\s]/gi, " ").replace(/\s+/g, " ").trim();
      if (/[a-z]{3,}/i.test(leftover)) noteParts.push(leftover);
      out.entries.push({ source: item ? `${base} – ${item}` : raw, name: resolved.name, match: resolved.match, category, kind, sets, meta, notes: noteParts.length ? noteParts.join(" · ") : null });
    }
  }
  if (!out.entries.length && lines.length) out.warnings.push("No exercises recognised. Write one exercise per line, e.g. “Bench press 3x10 @ 135”.");
  return out;
}

// ------------------------------------------------------------------ to activities
export interface ActivityInput {
  category: ActivityCategory;
  title: string;
  started_at: string;
  duration_seconds: number | null;
  completed: true;
  notes: string;
  metrics: Record<string, unknown>;
  blocks: Array<{ name: string; kind: BlockKind; meta: Record<string, unknown>; notes: string | null; sets: Array<ParsedSet & { type: "working"; completed: true }> }>;
}

/** Local wall-clock time in a zone -> ISO UTC. */
export function zonedIso(date: string, time: string, timeZone: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const p = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const asIfUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return new Date(guess - (asIfUtc - guess)).toISOString();
}

/** Estimated seconds for an entry (for a sensible start time when none was given). */
function entrySeconds(e: ParsedEntry): number {
  return e.sets.reduce((s, x) => s + (x.duration_seconds ?? 120), 0);
}

/**
 * Group entries into activities: one per category, sharing metrics.activity_group so the
 * visit counts once. Order of first appearance is kept.
 */
export function toActivityInputs(p: ParsedWorkout, opts: { timeZone: string; now?: Date; groupId: string }): ActivityInput[] {
  const now = opts.now ?? new Date();
  const total = p.entries.reduce((s, e) => s + entrySeconds(e), 0);
  const today = localDateKey(now, opts.timeZone);
  const start = p.time
    ? zonedIso(p.date, p.time, opts.timeZone)
    : p.date === today
      ? new Date(now.getTime() - Math.min(total, 3 * 3600) * 1000).toISOString()
      : zonedIso(p.date, "12:00", opts.timeZone);
  const byCat = new Map<ActivityCategory, ParsedEntry[]>();
  for (const e of p.entries) (byCat.get(e.category) ?? byCat.set(e.category, []).get(e.category)!).push(e);
  const multi = byCat.size > 1;
  return [...byCat.entries()].map(([category, entries]) => {
    const metrics: Record<string, unknown> = multi ? { activity_group: opts.groupId } : {};
    let duration: number | null = null;
    if (category === "Running" || category === "Cycling" || category === "Swimming" || category === "Sauna" || category === "Steam") {
      const ds = entries.flatMap((e) => e.sets.map((s) => s.duration_seconds)).filter((x): x is number => x != null);
      duration = ds.length ? ds.reduce((a, b) => a + b, 0) : null;
      const dist = entries.flatMap((e) => e.sets.map((s) => s.distance_m)).filter((x): x is number => x != null);
      if (dist.length) metrics[category === "Swimming" ? "total_distance_m" : category === "Running" || category === "Cycling" ? "distance_m" : "_"] = Math.round(dist.reduce((a, b) => a + b, 0) * 10) / 10;
      delete metrics._;
      const hr = entries.map((e) => e.meta.avg_hr).find((x) => typeof x === "number");
      if (hr && category !== "Sauna" && category !== "Steam") metrics.avg_hr = hr;
      if ((category === "Sauna" || category === "Steam") && typeof entries[0].meta.temperature === "number") {
        const t = entries[0].meta.temperature as number;
        metrics.temperature_c = entries[0].meta.temperature_unit === "F" ? Math.round(((t - 32) * 5) / 9) : t;
      }
    }
    const title =
      category === "Mobility" ? (entries.every((e) => /foam roll/i.test(e.name)) ? "Foam rolling" : "Mobility")
      : category === "Strength" ? (entries.filter((e) => e.kind !== "timed").length ? entries.filter((e) => e.kind !== "timed").slice(0, 3).map((e) => e.name).join(", ") : entries[0].name)
      : entries[0].name;
    return {
      category,
      title: title.slice(0, 160),
      started_at: start,
      duration_seconds: duration,
      completed: true as const,
      notes: "",
      metrics,
      blocks: entries.map((e) => ({
        name: e.name,
        kind: e.kind,
        meta: { ...e.meta, logged_from_text: true },
        notes: e.notes,
        sets: e.sets.map((s) => ({ ...s, type: "working" as const, completed: true as const })),
      })),
    };
  });
}

/** One-line human summary, e.g. for ChatGPT to read back. */
export function summarize(p: ParsedWorkout, fmtWeight: (kg: number) => string, fmtDistance: (m: number) => string = (m) => `${Math.round(m)} m`): string[] {
  return p.entries.map((e) => {
    const s = e.sets;
    const parts: string[] = [];
    if (s.length > 1 || s[0]?.reps != null) parts.push(s.every((x) => x.reps === s[0].reps) && s[0].reps != null ? `${s.length}×${s[0].reps}` : `${s.length} sets${s.some((x) => x.reps != null) ? ` (${s.map((x) => x.reps ?? "?").join("/")})` : ""}`);
    const ws = [...new Set(s.map((x) => x.weight_kg).filter((x): x is number => x != null))];
    if (ws.length) parts.push(`@ ${ws.map(fmtWeight).join("/")}`);
    const dur = s.reduce((a, x) => a + (x.duration_seconds ?? 0), 0);
    if (dur) parts.push(dur >= 60 ? `${Math.round(dur / 6) / 10} min` : `${dur} s`);
    const dist = s.reduce((a, x) => a + (x.distance_m ?? 0), 0);
    if (dist) parts.push(fmtDistance(dist));
    if (e.notes) parts.push(`(${e.notes})`);
    return `${e.name}${parts.length ? ` — ${parts.join(" ")}` : ""}`;
  });
}
