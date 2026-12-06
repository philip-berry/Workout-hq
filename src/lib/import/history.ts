import { parseCsv } from "./csv";

export const HISTORY_COLUMNS = [
  "index",
  "Date",
  "Exercise",
  "Reps",
  "Weight(kg)",
  "Duration(s)",
  "Distance(m)",
  "Incline",
  "Resistance",
  "isWarmup",
  "Note",
  "multiplier",
] as const;

/** Columns the export may omit. Some export variants have no `index` column. */
export const OPTIONAL_HISTORY_COLUMNS: readonly string[] = ["index"];

export type RawRecord = Record<string, string>;

export interface ParsedHistoryRow {
  rowNumber: number; // 1-based data row position in the file
  raw: RawRecord;
  /** Source `index` column if present, else null. */
  index: string | null;
  dateRaw: string;
  /** ISO UTC instant if the date carried an offset or a fallback zone was given. */
  startedAt: string | null;
  /** Offset as written in the source (e.g. "+0100"), null if none. */
  offset: string | null;
  exercise: string;
  reps: number | null;
  weightKg: number | null;
  durationS: number | null;
  distanceM: number | null;
  incline: number | null;
  resistance: number | null;
  isWarmup: boolean | null;
  note: string | null;
  multiplier: number | null;
}

export type IssueLevel = "error" | "warning";
export interface ImportIssue {
  rowNumber: number | null;
  level: IssueLevel;
  code: string;
  message: string;
}

export interface HistoryReport {
  totalRows: number;
  validRows: number;
  rejectedRows: number;
  distinctTimestamps: number;
  distinctExercises: number;
  warmupRows: number;
  firstDate: string | null;
  lastDate: string | null;
  duplicateContentRows: number;
  issues: ImportIssue[];
  missingColumns: string[];
  extraColumns: string[];
}

const DATE_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;

/** Offset in minutes of an IANA zone at a given UTC instant. */
function zoneOffsetMinutes(utcMs: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - utcMs) / 60000);
}

export function parseSourceDate(
  raw: string,
  fallbackTimeZone?: string,
): { startedAt: string | null; offset: string | null } {
  const m = DATE_RE.exec(raw.trim());
  if (!m) return { startedAt: null, offset: null };
  const [, y, mo, d, h, mi, s = "0", frac = "", off] = m;
  const ms = frac ? Math.round(Number(frac) * 1000) : 0;
  const naiveUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s, ms);
  if (off) {
    if (off === "Z") return { startedAt: new Date(naiveUtc).toISOString(), offset: "Z" };
    const sign = off[0] === "-" ? -1 : 1;
    const digits = off.slice(1).replace(":", "");
    const mins = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4)));
    return { startedAt: new Date(naiveUtc - mins * 60000).toISOString(), offset: off };
  }
  if (!fallbackTimeZone) return { startedAt: null, offset: null };
  // naive local time in fallback zone -> UTC (two-pass for DST edges)
  let guess = naiveUtc - zoneOffsetMinutes(naiveUtc, fallbackTimeZone) * 60000;
  guess = naiveUtc - zoneOffsetMinutes(guess, fallbackTimeZone) * 60000;
  return { startedAt: new Date(guess).toISOString(), offset: null };
}

function parseNum(v: string | undefined, code: string, rowNumber: number, issues: ImportIssue[]): number | null {
  const t = (v ?? "").trim();
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n)) {
    issues.push({ rowNumber, level: "error", code, message: `Not a number: "${t}"` });
    return null;
  }
  return n;
}

function parseBool(v: string | undefined): boolean | null {
  const t = (v ?? "").trim().toLowerCase();
  if (t === "") return null;
  if (["1", "true", "yes", "y"].includes(t)) return true;
  if (["0", "false", "no", "n"].includes(t)) return false;
  return null;
}

export function parseHistoryCsv(
  text: string,
  opts: { fallbackTimeZone?: string } = {},
): { rows: ParsedHistoryRow[]; report: HistoryReport } {
  const table = parseCsv(text);
  const header = (table[0] ?? []).map((h) => h.trim());
  const records: SourceRecord[] = [];
  const preIssues: ImportIssue[] = [];
  for (let i = 1; i < table.length; i++) {
    const cells = table[i];
    const raw: RawRecord = {};
    header.forEach((h, idx) => (raw[h] = cells[idx] ?? ""));
    if (cells.length !== header.length) {
      preIssues.push({ rowNumber: i, level: "warning", code: "column_count", message: `Expected ${header.length} columns, found ${cells.length}` });
    }
    records.push({ rowNumber: i, raw });
  }
  const result = parseHistoryRecords(records, { ...opts, header });
  result.report.issues.unshift(...preIssues);
  return result;
}

export interface SourceRecord {
  /** 1-based data row position in the source file. */
  rowNumber: number;
  raw: RawRecord;
}

/**
 * Parse raw records (from a CSV, or from `workout_import_rows.raw_record`)
 * into typed rows plus a validation report. Values are trimmed; "0.0" stays 0
 * here (normalization decides what 0 means).
 */
export function parseHistoryRecords(
  records: SourceRecord[],
  opts: { fallbackTimeZone?: string; header?: string[] } = {},
): { rows: ParsedHistoryRow[]; report: HistoryReport } {
  const issues: ImportIssue[] = [];
  const header = opts.header ?? [...new Set(records.flatMap((r) => Object.keys(r.raw)))];
  const missingColumns = HISTORY_COLUMNS.filter((c) => !header.includes(c) && !OPTIONAL_HISTORY_COLUMNS.includes(c));
  const extraColumns = header.filter((h) => !(HISTORY_COLUMNS as readonly string[]).includes(h));
  if (missingColumns.length) {
    issues.push({ rowNumber: null, level: "error", code: "missing_columns", message: `Missing columns: ${missingColumns.join(", ")}` });
  }
  const rows: ParsedHistoryRow[] = [];
  const timestamps = new Set<string>();
  const exercises = new Set<string>();
  const contentSeen = new Map<string, number>();
  let duplicateContentRows = 0;
  let rejected = 0;
  let warmups = 0;
  let first: string | null = null;
  let last: string | null = null;

  for (const { rowNumber, raw } of records) {
    const before = issues.length;
    const dateRaw = (raw["Date"] ?? "").trim();
    const exercise = (raw["Exercise"] ?? "").trim();
    if (!dateRaw) issues.push({ rowNumber, level: "error", code: "missing_date", message: "Date is empty" });
    if (!exercise) issues.push({ rowNumber, level: "error", code: "missing_exercise", message: "Exercise is empty" });
    const { startedAt, offset } = dateRaw ? parseSourceDate(dateRaw, opts.fallbackTimeZone) : { startedAt: null, offset: null };
    if (dateRaw && !startedAt) {
      issues.push({
        rowNumber,
        level: "warning",
        code: DATE_RE.test(dateRaw) ? "date_without_offset" : "unparsed_date",
        message: DATE_RE.test(dateRaw)
          ? `Date "${dateRaw}" has no timezone offset; choose a fallback timezone to normalize`
          : `Unrecognised date format "${dateRaw}"`,
      });
    }
    const parsed: ParsedHistoryRow = {
      rowNumber,
      raw,
      index: (raw["index"] ?? "").trim() || null,
      dateRaw,
      startedAt,
      offset,
      exercise,
      reps: parseNum(raw["Reps"], "bad_reps", rowNumber, issues),
      weightKg: parseNum(raw["Weight(kg)"], "bad_weight", rowNumber, issues),
      durationS: parseNum(raw["Duration(s)"], "bad_duration", rowNumber, issues),
      distanceM: parseNum(raw["Distance(m)"], "bad_distance", rowNumber, issues),
      incline: parseNum(raw["Incline"], "bad_incline", rowNumber, issues),
      resistance: parseNum(raw["Resistance"], "bad_resistance", rowNumber, issues),
      isWarmup: parseBool(raw["isWarmup"]),
      note: (raw["Note"] ?? "").trim() || null,
      multiplier: parseNum(raw["multiplier"], "bad_multiplier", rowNumber, issues),
    };
    for (const [k, v] of [["reps", parsed.reps], ["weight", parsed.weightKg], ["duration", parsed.durationS], ["distance", parsed.distanceM]] as const) {
      if (v != null && v < 0) issues.push({ rowNumber, level: "warning", code: `negative_${k}`, message: `Negative ${k}: ${v}` });
    }
    const rowHasError = issues.slice(before).some((x) => x.level === "error");
    if (rowHasError) rejected++;
    if (parsed.isWarmup) warmups++;
    if (dateRaw) timestamps.add(dateRaw);
    if (exercise) exercises.add(exercise);
    if (startedAt) {
      if (!first || startedAt < first) first = startedAt;
      if (!last || startedAt > last) last = startedAt;
    }
    const contentKey = header.filter((h) => h !== "index").map((h) => (raw[h] ?? "").trim()).join("\u0001");
    if (contentSeen.has(contentKey)) {
      duplicateContentRows++;
      issues.push({ rowNumber, level: "warning", code: "duplicate_content", message: `Same values as row ${contentSeen.get(contentKey)} (kept; review)` });
    } else contentSeen.set(contentKey, rowNumber);
    rows.push(parsed);
  }

  return {
    rows,
    report: {
      totalRows: rows.length,
      validRows: rows.length - rejected,
      rejectedRows: rejected,
      distinctTimestamps: timestamps.size,
      distinctExercises: exercises.size,
      warmupRows: warmups,
      firstDate: first,
      lastDate: last,
      duplicateContentRows,
      issues,
      missingColumns,
      extraColumns,
    },
  };
}
