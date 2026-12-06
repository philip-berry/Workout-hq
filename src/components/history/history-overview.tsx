"use client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Empty, Section, Stat, fmt } from "@/components/common/ui-bits";
import { LabeledBars } from "@/components/charts/charts";
import { CalendarHeatmap, ValueBars } from "@/components/charts/history-charts";
import { CATEGORY_META, type AnyCategory } from "@/lib/activities/categories";
import { fetchAllActivities, fetchAllSetTimings } from "@/lib/data/queries";
import { historyRollup, monthsOfYear, type SetTiming } from "@/lib/analytics/history";
import { localDateKey, todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTHS_LONG = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function useHistoryData() {
  const acts = useQuery({ queryKey: ["history-all-acts"], queryFn: () => fetchAllActivities(), staleTime: 5 * 60_000 });
  const timings = useQuery({ queryKey: ["history-all-set-timings"], queryFn: fetchAllSetTimings, staleTime: 5 * 60_000 });
  const byAct = useMemo(() => {
    const m = new Map<string, SetTiming[]>();
    for (const s of timings.data ?? []) (m.get(s.activity_id) ?? m.set(s.activity_id, []).get(s.activity_id)!).push(s);
    return m;
  }, [timings.data]);
  return { acts, timings, byAct };
}

export function HistoryOverview({ tz }: { tz: string }) {
  const { acts, timings, byAct } = useHistoryData();
  const [metric, setMetric] = useState<"sessions" | "hours">("sessions");
  const today = todayKey(tz);
  const thisYear = today.slice(0, 4);
  const [year, setYear] = useState(thisYear);

  const r = useMemo(() => historyRollup(acts.data ?? [], byAct, tz), [acts.data, byAct, tz]);

  if (acts.isLoading || timings.isLoading) return <p className="text-sm text-muted-foreground">Loading history…</p>;
  if (acts.error) return <p className="text-sm text-destructive">{(acts.error as Error).message}</p>;
  if (!r.years.length) return <Empty>No completed activities yet.</Empty>;

  const val = (b: { sessions: number; hours: number }) => (metric === "sessions" ? b.sessions : Math.round(b.hours * 10) / 10);
  const unit = metric === "sessions" ? "sessions" : "h";
  const dp = metric === "sessions" ? 0 : 1;

  const yb = r.years.find((y) => y.key === year) ?? r.years.at(-1)!;
  // Same period last year (year-to-date comparison for the current year).
  const cutoff = year === thisYear ? today.slice(5) : "12-31";
  const ytd = (y: string) => {
    const s = new Set<string>();
    let h = 0;
    for (const a of acts.data ?? []) {
      const d = localDateKey(a.started_at, tz);
      if (d.slice(0, 4) !== y || d.slice(5) > cutoff) continue;
      s.add((a.metrics?.activity_group as string | undefined) || a.id);
    }
    // hours from day buckets (already per local day)
    for (const [d, v] of r.days) if (d.slice(0, 4) === y && d.slice(5) <= cutoff) h += v.hours;
    return { sessions: s.size, hours: h };
  };
  const cur = ytd(year);
  const prev = ytd(String(Number(year) - 1));
  const delta = val(prev) > 0 ? Math.round(((val(cur) - val(prev)) / val(prev)) * 100) : null;
  const daysElapsed = year === thisYear
    ? Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${year}-01-01T00:00:00Z`)) / 86400000) + 1
    : 365;
  const perWeek = yb.sessions / (daysElapsed / 7);

  const months = monthsOfYear(r, year);
  const monthBars = months.map((m, i) => ({
    key: `${MONTHS_LONG[i]} ${year}`,
    label: MONTHS[i],
    value: year === thisYear && m.key > today.slice(0, 7) ? 0 : val(m),
    sub: metric === "sessions" ? `${fmt(m.hours, 1)} h` : `${m.sessions} sessions`,
  }));
  const yearBars = r.years.map((y) => ({ key: y.key, label: `’${y.key.slice(2)}`, value: val(y), sub: metric === "sessions" ? `${fmt(y.hours, 0)} h` : `${y.sessions} sessions` }));
  const cats = [...(r.categories.get(year)?.entries() ?? [])]
    .map(([c, x]) => ({ c, v: metric === "sessions" ? x.sessions : x.hours }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .map(({ c, v }) => ({ label: CATEGORY_META[c as AnyCategory]?.label ?? c, value: v, color: `var(--cat-${c.toLowerCase()}, var(--muted-foreground))`, display: `${fmt(v, dp)} ${unit}` }));
  const estShare = yb.hours > 0 ? Math.round((yb.estimatedHours / yb.hours) * 100) : 0;

  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1 rounded-xl bg-secondary p-1" role="tablist" aria-label="Measure">
          {(["sessions", "hours"] as const).map((k) => (
            <button key={k} role="tab" type="button" aria-selected={metric === k} onClick={() => setMetric(k)} className={cn("h-9 flex-1 rounded-lg text-sm font-medium capitalize", metric === k ? "bg-background shadow" : "text-muted-foreground")}>
              {k}
            </button>
          ))}
        </div>
        <select aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)} className="h-11 rounded-xl border border-input bg-transparent px-2 font-semibold">
          {r.years.map((y) => <option key={y.key} value={y.key}>{y.key}</option>).reverse()}
        </select>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label={`Sessions · ${year}`} value={fmt(yb.sessions)} sub={metric === "sessions" && delta != null ? `${delta >= 0 ? "+" : ""}${delta}% vs ${Number(year) - 1}${year === thisYear ? " to date" : ""}` : undefined} />
        <Stat label={`Hours · ${year}`} value={fmt(yb.hours, 0)} unit="h" sub={metric === "hours" && delta != null ? `${delta >= 0 ? "+" : ""}${delta}% vs ${Number(year) - 1}${year === thisYear ? " to date" : ""}` : estShare ? `${estShare}% estimated` : undefined} />
        <Stat label="Active days" value={fmt(yb.activeDays)} sub={`${Math.round((yb.activeDays / daysElapsed) * 100)}% of days`} />
        <Stat label="Per week" value={fmt(perWeek, 1)} unit="sessions" sub={yb.sessions ? `${fmt((yb.hours / yb.sessions) * 60, 0)} min avg` : undefined} />
      </div>

      <Section title={`${metric === "sessions" ? "Sessions" : "Hours"} by year`}>
        <div className="rounded-2xl bg-card p-3">
          <ValueBars data={yearBars} unit={unit} dp={metric === "sessions" ? 0 : 0} highlight={year} onPick={setYear} />
          <p className="px-1 text-xs text-muted-foreground">Tap a year to see it by month.</p>
        </div>
      </Section>

      <Section title={`${year} by month`}>
        <div className="rounded-2xl bg-card p-3">
          <ValueBars data={monthBars} unit={unit} dp={dp} showLabels={metric === "sessions"} />
        </div>
      </Section>

      <Section title={`Last 12 months · ${metric}`}>
        <div className="rounded-2xl bg-card p-3">
          <CalendarHeatmap days={r.days} today={today} metric={metric} />
        </div>
      </Section>

      {cats.length > 0 && (
        <Section title={`${year} mix · ${metric}`}>
          <div className="rounded-2xl bg-card p-4"><LabeledBars rows={cats} /></div>
        </Section>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        A session is one visit: imported activities logged together count once. Hours use recorded durations; where none was recorded (most imported workouts), time is estimated from sets at about 2 minutes per set, capped at 3 hours.
        {yb.unknownTime ? ` ${yb.unknownTime} activities in ${year} have no time information and add no hours.` : ""}
      </p>
    </div>
  );
}
