/** Date helpers that respect the user's configured IANA timezone. */
export function localDateKey(iso: string | number | Date, timeZone: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function todayKey(timeZone: string): string {
  return localDateKey(Date.now(), timeZone);
}

/** Monday-based week start key (YYYY-MM-DD) for a date key. */
export function weekStartKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function formatDay(iso: string, timeZone: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) {
  return new Intl.DateTimeFormat("en-US", { timeZone, ...opts }).format(new Date(iso));
}

export function formatTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** Current consecutive-day streak ending today or yesterday. */
export function streakDays(activeDayKeys: Set<string>, today: string): number {
  let cursor = activeDayKeys.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (activeDayKeys.has(cursor)) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}
