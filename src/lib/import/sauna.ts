/**
 * Sauna / steam logs → Sauna and Steam activities. Pure.
 * Formats:
 *  - "app": semicolon-separated sauna-app export (DURATIONUNIT;TEMPERATUREUNIT;START;SAUNATYPE;…;ID)
 *  - "csv": comma-separated "Sauna Type,Temperature (F),Duration (min),Humidity (%),Start Time,Cold Shower / Plunge,Heart Rate,Notes"
 * Start times are local wall-clock ("1/3/23, 2:16 PM") in the owner's time zone.
 */
/** Accepted ranges, mirroring metricsByCategory.Sauna/Steam (kept here so scripts can run without path aliases). */
const RANGES = {
  Sauna: { temperature_c: [20, 130], humidity_pct: [0, 100] },
  Steam: { temperature_c: [20, 70], humidity_pct: [0, 100] },
} as const;

export interface SaunaSession {
  source: "sauna_app" | "sauna_csv";
  /** Stable id: the app's own ID, or type+local start for the CSV. */
  external_id: string;
  category: "Sauna" | "Steam";
  /** Local wall-clock start "YYYY-MM-DDTHH:MM". */
  local_start: string;
  duration_seconds: number | null;
  temperature_c: number | null;
  humidity_pct: number | null;
  avg_hr: number | null;
  cold_after: boolean | null;
  notes: string;
  raw: Record<string, string>;
}

/** Split one CSV line, honouring double quotes. */
function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === sep && !q) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** "1/3/23, 2:16 PM" or "10/11/26, 9:31 AM" → "2023-01-03T14:16". */
export function parseLocalStart(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(s.trim());
  if (!m) return null;
  const [, mo, d, y, h, mi, ap] = m;
  let hour = Number(h) % 12;
  if (ap.toUpperCase() === "PM") hour += 12;
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  const pad = (n: number | string) => String(n).padStart(2, "0");
  return `${year}-${pad(mo)}-${pad(d)}T${pad(hour)}:${mi}`;
}

const num = (s: string | undefined) => {
  if (s == null) return null;
  const v = Number(s.replace(/[^\d.-]/g, ""));
  return s.trim() && s.trim() !== "--" && Number.isFinite(v) ? v : null;
};
const fToC = (f: number) => Math.round(((f - 32) * 5) / 9 * 10) / 10;
const yes = (s: string | undefined) => (s == null || s === "" ? null : /^(true|yes|y|1)$/i.test(s.trim()));

function categoryOf(type: string): "Sauna" | "Steam" | null {
  const t = type.toLowerCase();
  if (/steam/.test(t)) return "Steam";
  if (/sauna|traditional|infrared|dry|finnish/.test(t)) return "Sauna";
  return null;
}

/** Keep a value only if the category's metrics schema accepts it (e.g. steam is ≤ 70 °C). */
function accepted(category: "Sauna" | "Steam", key: "temperature_c" | "humidity_pct" | "avg_hr", v: number | null) {
  if (v == null) return null;
  if (key === "avg_hr") return v >= 20 && v <= 250 ? Math.round(v) : null;
  const [lo, hi] = RANGES[category][key];
  return v >= lo && v <= hi ? v : null;
}

function build(source: SaunaSession["source"], raw: Record<string, string>, f: { type: string; start: string; durationMin: string; tempF: string; tempUnit?: string; humidity: string; hr: string; cold: string; notes: string; id?: string }): SaunaSession | null {
  const category = categoryOf(f.type);
  const local_start = parseLocalStart(f.start);
  if (!category || !local_start) return null;
  const t = num(f.tempF);
  const tempC = t == null ? null : f.tempUnit && /C/i.test(f.tempUnit) && !/F/i.test(f.tempUnit) ? t : fToC(t);
  const dur = num(f.durationMin);
  const cold = yes(f.cold);
  const notes = [f.notes?.trim(), cold ? "Cold shower / plunge after" : ""].filter(Boolean).join(" · ");
  return {
    source,
    external_id: f.id?.trim() || `${category}|${local_start}`,
    category,
    local_start,
    duration_seconds: dur != null && dur > 0 ? Math.round(dur * 60) : null,
    temperature_c: accepted(category, "temperature_c", tempC),
    humidity_pct: accepted(category, "humidity_pct", num(f.humidity)),
    avg_hr: accepted(category, "avg_hr", num(f.hr)),
    cold_after: cold,
    notes,
    raw,
  };
}

export interface SaunaParse { sessions: SaunaSession[]; rejected: { line: number; text: string }[] }

export function parseSaunaLog(text: string): SaunaParse {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const header = lines[0] ?? "";
  const app = header.includes(";") && /SAUNATYPE/i.test(header);
  const sep = app ? ";" : ",";
  const cols = splitLine(header, sep).map((c) => c.toUpperCase());
  const idx = (re: RegExp) => cols.findIndex((c) => re.test(c));
  const ix = app
    ? { type: idx(/^SAUNATYPE$/), start: idx(/^START$/), dur: idx(/^DURATION$/), temp: idx(/^TEMPERATURE$/), unit: idx(/^TEMPERATUREUNIT$/), hum: idx(/^HUMIDITY$/), hr: idx(/^HEARTRATE$/), cold: idx(/^COLDSHOWER$/), notes: idx(/^NOTES$/), id: idx(/^ID$/) }
    : { type: idx(/SAUNA TYPE/), start: idx(/START/), dur: idx(/DURATION/), temp: idx(/TEMPERATURE/), unit: -1, hum: idx(/HUMIDITY/), hr: idx(/HEART/), cold: idx(/COLD/), notes: idx(/NOTES/), id: -1 };
  const sessions: SaunaSession[] = [];
  const rejected: SaunaParse["rejected"] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || /^Version:/i.test(line.trim())) continue;
    const v = splitLine(line, sep);
    const g = (k: number) => (k >= 0 ? v[k] ?? "" : "");
    const raw = Object.fromEntries(cols.map((c, k) => [c, v[k] ?? ""]));
    const s = build(app ? "sauna_app" : "sauna_csv", raw, {
      type: g(ix.type), start: g(ix.start), durationMin: g(ix.dur), tempF: g(ix.temp), tempUnit: g(ix.unit), humidity: g(ix.hum), hr: g(ix.hr), cold: g(ix.cold), notes: g(ix.notes), id: g(ix.id),
    });
    if (s) sessions.push(s);
    else rejected.push({ line: i + 1, text: line });
  }
  return { sessions, rejected };
}

/** Drop sessions that repeat an earlier one (same category, starts within 15 minutes). */
export function dedupeSessions(all: SaunaSession[]): { kept: SaunaSession[]; duplicates: SaunaSession[] } {
  const kept: SaunaSession[] = [];
  const duplicates: SaunaSession[] = [];
  const t = (s: SaunaSession) => Date.parse(`${s.local_start}:00Z`);
  for (const s of all) {
    if (kept.some((k) => k.category === s.category && Math.abs(t(k) - t(s)) <= 15 * 60_000)) duplicates.push(s);
    else kept.push(s);
  }
  return { kept, duplicates };
}

/** Metrics for the activity row (schema-valid keys only, plus provenance). */
export function saunaMetrics(s: SaunaSession): Record<string, unknown> {
  const m: Record<string, unknown> = {};
  if (s.temperature_c != null) m.temperature_c = s.temperature_c;
  if (s.humidity_pct != null) m.humidity_pct = s.humidity_pct;
  m.imported = { source: s.source, external_id: s.external_id, raw: s.raw };
  return m;
}
