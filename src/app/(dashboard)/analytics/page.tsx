"use client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { Empty, Section, Stat, fmt } from "@/components/common/ui-bits";
import { LabeledBars, TrendLine, WeeklyBars, type Point } from "@/components/charts/charts";
import { useUser } from "@/components/providers";
import { CATEGORY_META, type AnyCategory } from "@/lib/activities/categories";
import { fetchAllActivities, fetchSetsForActivities } from "@/lib/data/queries";
import { estimateOneRepMax } from "@/lib/analytics/strength";
import { activitySeconds } from "@/lib/analytics/history";
import { activityDistanceM, setKind, setType, setsByActivity, strengthVolumeKg, summarize, weeklySeries } from "@/lib/analytics/summary";
import { addDays, localDateKey, todayKey, weekStartKey } from "@/lib/dates";
import { kgToDisplay, metersToDisplay, metersToSwim } from "@/lib/units";
import type { ActivityRow, ActivitySetRow } from "@/lib/workout/types";
import { cn } from "@/lib/utils";
import { ValueBars } from "@/components/charts/history-charts";
import { MUSCLES, MUSCLE_LABEL, setsByMuscle } from "@/lib/analytics/muscles";

const PERIODS = [
  { key: "week", label: "Week", days: 7 },
  { key: "month", label: "Month", days: 30 },
  { key: "quarter", label: "Quarter", days: 91 },
  { key: "year", label: "Year", days: 365 },
  { key: "all", label: "All", days: null },
] as const;

export default function AnalyticsPage() {
  const { prefs } = useUser();
  const tz = prefs.timezone;
  const u = prefs.units;
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["key"]>("quarter");
  const p = PERIODS.find((x) => x.key === period)!;
  const today = todayKey(tz);
  const from = p.days ? new Date(Date.parse(`${addDays(today, -p.days + 1)}T00:00:00Z`) - 86400000).toISOString() : undefined;

  const acts = useQuery({ queryKey: ["analytics-acts", period, today], queryFn: () => fetchAllActivities({ from }) });
  const inRange = useMemo(() => {
    const startKey = p.days ? addDays(today, -p.days + 1) : "0000";
    return (acts.data ?? []).filter((a) => localDateKey(a.started_at, tz) >= startKey);
  }, [acts.data, p.days, today, tz]);
  const setIds = inRange.filter((a) => ["Strength", "Swimming", "Running", "Cycling", "Mobility"].includes(a.category)).map((a) => a.id);
  const sets = useQuery({ queryKey: ["analytics-sets", setIds], queryFn: () => fetchSetsForActivities(setIds), enabled: acts.isSuccess });
  const bySet = useMemo(() => setsByActivity(sets.data ?? []), [sets.data]);
  const s = summarize(inRange, bySet, tz);
  const strengthSets = useMemo(() => {
    const ids = new Set(inRange.filter((a) => a.category === "Strength").map((a) => a.id));
    return (sets.data ?? []).filter((x) => ids.has(x.activity_id));
  }, [inRange, sets.data]);

  const weeks = useMemo(() => {
    const start = inRange.length ? weekStartKey(localDateKey(inRange.at(-1)!.started_at, tz)) : weekStartKey(today);
    const out: string[] = [];
    for (let k = start; k <= today; k = addDays(k, 7)) out.push(k);
    return out.slice(-60);
  }, [inRange, today, tz]);

  const series = (fn: (a: ActivityRow) => number | null, cat?: AnyCategory): Point[] => {
    const m = weeklySeries(cat ? inRange.filter((a) => a.category === cat) : inRange, tz, fn);
    return weeks.map((w) => ({ label: w.slice(5), value: m.get(w) ?? 0 }));
  };
  const hasAny = (cat: AnyCategory) => inRange.some((a) => a.category === cat);

  const distribution = (Object.entries(s.byCategory) as Array<[AnyCategory, number]>)
    .sort((a, b) => b[1] - a[1])
    .map(([c, n]) => ({ label: CATEGORY_META[c].label, value: n, color: `var(--cat-${c.toLowerCase()}, var(--muted-foreground))`, display: `${n}` }));

  return (
    <div>
      <PageHeader title="Analytics" />
      <div className="flex gap-1 rounded-xl bg-secondary p-1" role="tablist">
        {PERIODS.map((x) => (
          <button key={x.key} role="tab" aria-selected={period === x.key} type="button" onClick={() => setPeriod(x.key)} className={cn("h-9 flex-1 rounded-lg text-sm font-medium", period === x.key ? "bg-background shadow" : "text-muted-foreground")}>
            {x.label}
          </button>
        ))}
      </div>

      {acts.isLoading ? (
        <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
      ) : acts.error ? (
        <p className="mt-6 text-sm text-destructive">{(acts.error as Error).message}</p>
      ) : !inRange.length ? (
        <div className="mt-6"><Empty>No completed activities in this period.</Empty></div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Stat label="Activities" value={s.activities} />
            <Stat label="Active days" value={s.activeDays} sub={p.days ? `${Math.round((s.activeDays / p.days) * 100)}% of days` : undefined} />
            <Stat label="Recorded time" value={s.minutes != null ? fmt(s.minutes / 60, 1) : "—"} unit={s.minutes != null ? "h" : undefined} />
          </div>

          <Section title="Consistency · activities per week">
            <div className="rounded-2xl bg-card p-3"><WeeklyBars data={series(() => 1)} /></div>
          </Section>

          <Section title="Activity distribution">
            <div className="rounded-2xl bg-card p-4"><LabeledBars rows={distribution} /></div>
          </Section>

          <Section title="When you train">
            <div className="rounded-2xl bg-card p-3"><ValueBars data={weekdayBars(inRange, tz)} unit="activities" height={160} /></div>
          </Section>

          {hasAny("Strength") && <MuscleBalance sets={strengthSets} />}
          {hasAny("Strength") && <TopExercises sets={strengthSets} />}

          {hasAny("Strength") && (
            <Section title={`Strength · weekly volume (${u.weight})`}>
              <div className="rounded-2xl bg-card p-3">
                <WeeklyBars data={series((a) => { const v = strengthVolumeKg(bySet.get(a.id) ?? []); return v != null ? kgToDisplay(v, u.weight, 0) : null; }, "Strength")} unit={u.weight} color="var(--cat-strength)" />
                <p className="px-1 text-xs text-muted-foreground">Working sets only. Bodyweight counts added load only; assisted and timed sets are excluded.</p>
              </div>
              <ExerciseProgress sets={sets.data ?? []} acts={inRange} />
              <PersonalRecords sets={sets.data ?? []} />
            </Section>
          )}

          {hasAny("Swimming") && (
            <Section title={`Swimming · weekly distance (${u.swim})`}>
              <div className="rounded-2xl bg-card p-3"><WeeklyBars data={series((a) => { const d = activityDistanceM(a, bySet.get(a.id)); return d != null ? metersToSwim(d, u.swim) : null; }, "Swimming")} unit={u.swim} color="var(--cat-swimming)" /></div>
            </Section>
          )}
          {hasAny("Running") && (
            <Section title={`Running · weekly distance (${u.distance})`}>
              <div className="rounded-2xl bg-card p-3"><WeeklyBars data={series((a) => { const d = activityDistanceM(a, bySet.get(a.id)); return d != null ? metersToDisplay(d, u.distance) : null; }, "Running")} unit={u.distance} color="var(--cat-running)" /></div>
            </Section>
          )}
          {hasAny("Cycling") && (
            <Section title={`Cycling · weekly distance (${u.distance})`}>
              <div className="rounded-2xl bg-card p-3"><WeeklyBars data={series((a) => { const d = activityDistanceM(a, bySet.get(a.id)); return d != null ? metersToDisplay(d, u.distance) : null; }, "Cycling")} unit={u.distance} color="var(--cat-cycling)" /></div>
            </Section>
          )}
          {(["Mobility", "Sauna", "Steam"] as const).filter(hasAny).map((c) => (
            <Section key={c} title={`${CATEGORY_META[c].label} · weekly minutes`}>
              <div className="rounded-2xl bg-card p-3"><WeeklyBars data={series((a) => { const t = activitySeconds(a, bySet.get(a.id)); return t ? t.seconds / 60 : null; }, c)} unit="min" color={`var(--cat-${c.toLowerCase()})`} />
                {c === "Mobility" && <p className="px-1 text-xs text-muted-foreground">Recorded time where there is one; otherwise 2 minutes per set (foam rolling, stretches) or the set&apos;s own time.</p>}
              </div>
            </Section>
          ))}
          {hasAny("Golf") && <GolfSummary acts={inRange.filter((a) => a.category === "Golf")} />}
          {inRange.some((a) => a.category === "Unclassified") && (
            <p className="mt-6 text-xs text-muted-foreground">{inRange.filter((a) => a.category === "Unclassified").length} unclassified imported activities are counted in totals but excluded from activity-specific charts.</p>
          )}
        </>
      )}
    </div>
  );
}

function ExerciseProgress({ sets, acts }: { sets: ActivitySetRow[]; acts: ActivityRow[] }) {
  const { prefs } = useUser();
  const u = prefs.units;
  const names = useMemo(() => {
    const c = new Map<string, number>();
    for (const s of sets) if (setKind(s) === "weighted" && s.weight_kg) c.set(s.exercise, (c.get(s.exercise) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  }, [sets]);
  const [pick, setPick] = useState<string>("");
  const name = pick || names[0];
  const [metric, setMetric] = useState<"e1rm" | "max">("e1rm");
  const data = useMemo(() => {
    const date = new Map(acts.map((a) => [a.id, a.started_at]));
    const per = new Map<string, { e1rm: number | null; max: number | null; t: string }>();
    for (const s of sets) {
      if (s.exercise !== name || setType(s) === "warmup" || !s.weight_kg || !s.reps) continue;
      const t = date.get(s.activity_id);
      if (!t) continue;
      const cur = per.get(s.activity_id) ?? { e1rm: null, max: null, t };
      const e = estimateOneRepMax(s.weight_kg, s.reps);
      if (e != null) cur.e1rm = Math.max(cur.e1rm ?? 0, e);
      cur.max = Math.max(cur.max ?? 0, s.weight_kg);
      per.set(s.activity_id, cur);
    }
    return [...per.values()].sort((a, b) => a.t.localeCompare(b.t)).map((x) => ({
      label: localDateKey(x.t, prefs.timezone).slice(5),
      value: (metric === "e1rm" ? x.e1rm : x.max) != null ? kgToDisplay((metric === "e1rm" ? x.e1rm : x.max)!, u.weight) : null,
    }));
  }, [sets, acts, name, metric, prefs, u]);
  if (!names.length) return null;
  return (
    <div className="mt-3 rounded-2xl bg-card p-3">
      <div className="mb-2 flex gap-2">
        <select aria-label="Exercise" value={name} onChange={(e) => setPick(e.target.value)} className="h-10 min-w-0 flex-1 rounded-xl border border-input bg-transparent px-2">
          {names.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <select aria-label="Metric" value={metric} onChange={(e) => setMetric(e.target.value as "e1rm" | "max")} className="h-10 rounded-xl border border-input bg-transparent px-2">
          <option value="e1rm">Est. 1RM</option>
          <option value="max">Max weight</option>
        </select>
      </div>
      {data.length < 2 ? <p className="p-4 text-center text-sm text-muted-foreground">Need at least two sessions to show a trend.</p> : <TrendLine data={data} unit={u.weight} color="var(--cat-strength)" />}
      {metric === "e1rm" && <p className="px-1 text-xs text-muted-foreground">Estimated with the Epley formula from working sets of 1–12 reps.</p>}
    </div>
  );
}

function PersonalRecords({ sets }: { sets: ActivitySetRow[] }) {
  const { prefs } = useUser();
  const u = prefs.units;
  const rows = useMemo(() => {
    const m = new Map<string, { max: number; e1rm: number | null; reps: number }>();
    for (const s of sets) {
      if (setKind(s) !== "weighted" || setType(s) === "warmup" || !s.weight_kg || !s.reps) continue;
      const cur = m.get(s.exercise) ?? { max: 0, e1rm: null, reps: 0 };
      if (s.weight_kg > cur.max) { cur.max = s.weight_kg; cur.reps = s.reps; }
      const e = estimateOneRepMax(s.weight_kg, s.reps);
      if (e != null) cur.e1rm = Math.max(cur.e1rm ?? 0, e);
      m.set(s.exercise, cur);
    }
    return [...m.entries()].sort((a, b) => (b[1].e1rm ?? 0) - (a[1].e1rm ?? 0)).slice(0, 12);
  }, [sets]);
  if (!rows.length) return null;
  return (
    <div className="mt-3 overflow-hidden rounded-2xl bg-card">
      <p className="px-4 pt-3 text-sm font-semibold">Best lifts in this period</p>
      <table className="mt-2 w-full text-sm">
        <thead className="text-xs text-muted-foreground"><tr><th className="px-4 py-1 text-left font-medium">Exercise</th><th className="px-2 text-right font-medium">Heaviest</th><th className="px-4 text-right font-medium">Est. 1RM</th></tr></thead>
        <tbody>
          {rows.map(([n, r]) => (
            <tr key={n} className="border-t">
              <td className="px-4 py-2">{n}</td>
              <td className="px-2 text-right tabular">{kgToDisplay(r.max, u.weight)} × {r.reps}</td>
              <td className="px-4 text-right tabular">{r.e1rm != null ? kgToDisplay(r.e1rm, u.weight) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GolfSummary({ acts }: { acts: ActivityRow[] }) {
  const { prefs } = useUser();
  const rounds = acts.filter((a) => typeof a.metrics?.score === "number" && (a.metrics?.session_type ?? "round") === "round");
  const r18 = rounds.filter((a) => a.metrics?.holes !== 9).map((a) => a.metrics!.score as number);
  const r9 = rounds.filter((a) => a.metrics?.holes === 9).map((a) => a.metrics!.score as number);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const trend = rounds.filter((a) => a.metrics?.holes !== 9).slice().reverse().map((a) => ({ label: localDateKey(a.started_at, prefs.timezone).slice(5), value: a.metrics!.score as number }));
  return (
    <Section title="Golf">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Rounds" value={rounds.length} sub={`${acts.length - rounds.length} range/practice`} />
        <Stat label="Avg (18)" value={fmt(avg(r18), 1)} sub={r9.length ? `9-hole avg ${fmt(avg(r9), 1)}` : undefined} />
        <Stat label="Best (18)" value={r18.length ? Math.min(...r18) : "—"} />
      </div>
      {trend.length >= 2 && <div className="mt-3 rounded-2xl bg-card p-3"><TrendLine data={trend} color="var(--cat-golf)" /></div>}
      <p className="mt-2 text-xs text-muted-foreground">Scores only — not an official handicap.</p>
    </Section>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function weekdayBars(acts: ActivityRow[], tz: string) {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const a of acts) c[(new Date(`${localDateKey(a.started_at, tz)}T12:00:00Z`).getUTCDay() + 6) % 7]++;
  return WEEKDAYS.map((d, i) => ({ key: d, label: d.slice(0, 2), value: c[i] }));
}

function MuscleBalance({ sets }: { sets: ActivitySetRow[] }) {
  const rows = useMemo(() => {
    const m = setsByMuscle(sets);
    return MUSCLES.filter((k) => m[k] > 0)
      .sort((a, b) => m[b] - m[a])
      .map((k) => ({ label: MUSCLE_LABEL[k], value: m[k], color: "var(--cat-strength)", display: `${fmt(m[k], 0)} sets` }));
  }, [sets]);
  if (!rows.length) return null;
  return (
    <Section title="Muscle balance · working sets">
      <div className="rounded-2xl bg-card p-4">
        <LabeledBars rows={rows} />
        <p className="mt-3 text-xs text-muted-foreground">Primary muscles count a full set, secondary muscles part of one. Warm-ups are excluded.</p>
      </div>
    </Section>
  );
}

function TopExercises({ sets }: { sets: ActivitySetRow[] }) {
  const rows = useMemo(() => {
    const c = new Map<string, number>();
    for (const s of sets) if (setType(s) !== "warmup") c.set(s.exercise, (c.get(s.exercise) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
      .map(([n, v]) => ({ label: n, value: v, color: "var(--cat-strength)", display: `${v} sets` }));
  }, [sets]);
  if (!rows.length) return null;
  return (
    <Section title="Most-trained exercises">
      <div className="rounded-2xl bg-card p-4"><LabeledBars rows={rows} /></div>
    </Section>
  );
}
