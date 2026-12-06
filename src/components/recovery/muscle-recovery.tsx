"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { BodyFigure, LoadLegend, loadFill } from "./body-map";
import { fetchActivities, fetchAllActivities, fetchSetsForActivities } from "@/lib/data/queries";
import { FRESH_PCT, MUSCLES, MUSCLE_LABEL, NOT_WORKOUT, recoveryModel, type Muscle, type RecoveryModel } from "@/lib/analytics/muscles";
import { setsByActivity } from "@/lib/analytics/summary";
import { cn } from "@/lib/utils";

const WINDOW_DAYS = 10;

/** Loads the last 10 days of sessions (enough for exponential decay to settle) and builds the model. */
export function useMuscleRecovery() {
  // Rounded to the hour and captured once, so the query key is stable across renders.
  const [hour] = useState(() => Math.floor(Date.now() / 3600000));
  const q = useQuery({
    queryKey: ["muscle-recovery", hour],
    queryFn: async () => {
      const from = new Date((hour - WINDOW_DAYS * 24) * 3600000).toISOString();
      const [acts, recent] = await Promise.all([
        fetchAllActivities({ from }),
        fetchActivities({ completedOnly: true, limit: 40 }),
      ]);
      const ids = acts.filter((a) => a.category !== "Mobility" && !NOT_WORKOUT.has(a.category)).map((a) => a.id);
      const sets = await fetchSetsForActivities(ids);
      return { acts, recent, sets };
    },
  });
  const model = useMemo<RecoveryModel | null>(() => {
    if (!q.data) return null;
    const now = new Date();
    const m = recoveryModel(q.data.acts, setsByActivity(q.data.sets), now);
    if (!m.lastWorkoutAt) {
      // Last workout older than the window: find it from the latest sessions.
      const last = q.data.recent.find((a) => !NOT_WORKOUT.has(a.category) && Date.parse(a.started_at) <= now.getTime());
      if (last) {
        m.lastWorkoutAt = last.started_at;
        m.daysSinceLastWorkout = Math.floor((now.getTime() - Date.parse(last.started_at)) / 86400000);
      }
    }
    return m;
  }, [q.data]);
  return { ...q, model };
}

function relDays(iso: string | null): string {
  if (!iso) return "—";
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

function hoursLabel(h: number): string {
  if (h <= 0) return "Fresh";
  if (h < 24) return `~${h} h`;
  return `~${Math.round(h / 24 * 2) / 2} d`;
}

function Headline({ model }: { model: RecoveryModel }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-2xl bg-card p-4">
        <p className="text-xs font-medium text-muted-foreground">Days since last workout</p>
        <p className="mt-1 text-3xl font-bold tabular tracking-tight">{model.daysSinceLastWorkout ?? "—"}</p>
      </div>
      <div className="rounded-2xl bg-card p-4">
        <p className="text-xs font-medium text-muted-foreground">Fresh muscle groups</p>
        <p className="mt-1 text-3xl font-bold tabular tracking-tight">
          {model.freshCount}<span className="ml-1 text-sm font-medium text-muted-foreground">/ {MUSCLES.length}</span>
        </p>
      </div>
    </div>
  );
}

/** Full panel for the Recovery tab. */
export function MuscleRecoveryPanel() {
  const { model, isLoading, error } = useMuscleRecovery();
  const [mode, setMode] = useState<"recovery" | "volume">("recovery");
  const [sel, setSel] = useState<Muscle | null>(null);

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading muscle recovery…</p>;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (!model) return null;

  const maxSets = Math.max(1, ...MUSCLES.map((m) => model.muscles[m].sets7d));
  const values = Object.fromEntries(
    MUSCLES.map((m) => [m, mode === "recovery" ? model.muscles[m].fatigue : model.muscles[m].sets7d / maxSets]),
  ) as Record<Muscle, number>;
  const hue = mode === "recovery" ? "var(--load)" : "var(--primary)";
  const floor = mode === "recovery" ? 1 - FRESH_PCT / 100 : 0;
  const ordered = [...MUSCLES].sort((a, b) =>
    mode === "recovery" ? model.muscles[a].recoveryPct - model.muscles[b].recoveryPct : model.muscles[b].sets7d - model.muscles[a].sets7d,
  );
  const s = sel ? model.muscles[sel] : null;

  return (
    <div>
      <Headline model={model} />
      <div className="mt-3 rounded-2xl bg-card p-3">
        <div className="flex gap-1 rounded-xl bg-secondary p-1" role="tablist" aria-label="Body map view">
          {(["recovery", "volume"] as const).map((k) => (
            <button key={k} role="tab" type="button" aria-selected={mode === k} onClick={() => setMode(k)}
              className={cn("h-9 flex-1 rounded-lg text-sm font-medium", mode === k ? "bg-background shadow" : "text-muted-foreground")}>
              {k === "recovery" ? "Recovery" : "Last 7 days"}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 px-4">
          <figure><BodyFigure side="front" values={values} hue={hue} floor={floor} selected={sel} onSelect={setSel} label="Front muscles" className="mx-auto max-h-80" /><figcaption className="text-center text-xs text-muted-foreground">Front</figcaption></figure>
          <figure><BodyFigure side="back" values={values} hue={hue} floor={floor} selected={sel} onSelect={setSel} label="Back muscles" className="mx-auto max-h-80" /><figcaption className="text-center text-xs text-muted-foreground">Back</figcaption></figure>
        </div>
        <div className="mt-3">
          {mode === "recovery" ? <LoadLegend low="Fresh" high="Heavily loaded" /> : <LoadLegend low="None" high={`${Math.round(maxSets)} sets`} hue="var(--primary)" floor={0} />}
        </div>
        <div className="mt-3 min-h-16 rounded-xl bg-secondary/60 p-3 text-sm" aria-live="polite">
          {s ? (
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              <p className="col-span-2 font-semibold">{MUSCLE_LABEL[s.muscle]}</p>
              <p className="text-muted-foreground">Recovered</p><p className="text-right tabular">{s.recoveryPct}%</p>
              <p className="text-muted-foreground">Fully fresh in</p><p className="text-right tabular">{hoursLabel(s.hoursToFresh)}</p>
              <p className="text-muted-foreground">Last trained</p><p className="text-right">{relDays(s.lastTrainedAt)}</p>
              <p className="text-muted-foreground">Sets, last 7 days</p><p className="text-right tabular">{s.sets7d}</p>
            </div>
          ) : (
            <p className="text-muted-foreground">Tap a muscle for details.</p>
          )}
        </div>
      </div>

      <div className="mt-3 overflow-hidden rounded-2xl bg-card">
        <table className="w-full text-sm">
          <caption className="px-4 pt-3 text-left text-sm font-semibold">{mode === "recovery" ? "Recovery by muscle" : "Effective sets by muscle, last 7 days"}</caption>
          <thead className="text-xs text-muted-foreground">
            <tr><th className="px-4 py-1 text-left font-medium">Muscle</th><th className="w-2/5 px-2 font-medium"><span className="sr-only">Meter</span></th><th className="px-4 text-right font-medium">{mode === "recovery" ? "Recovered" : "Sets"}</th></tr>
          </thead>
          <tbody>
            {ordered.map((m) => {
              const st = model.muscles[m];
              const frac = mode === "recovery" ? st.recoveryPct / 100 : st.sets7d / maxSets;
              return (
                <tr key={m} className={cn("border-t", sel === m && "bg-secondary/60")} onClick={() => setSel(m)}>
                  <td className="px-4 py-2">{MUSCLE_LABEL[m]}</td>
                  <td className="px-2">
                    <span className="block h-2 overflow-hidden rounded-full bg-secondary">
                      <span className="block h-full rounded-full" style={{ width: `${Math.max(2, frac * 100)}%`, background: mode === "recovery" ? (st.recoveryPct >= FRESH_PCT ? "var(--primary)" : loadFill(st.fatigue)) : "var(--primary)" }} />
                    </span>
                  </td>
                  <td className="px-4 text-right tabular">{mode === "recovery" ? `${st.recoveryPct}%` : st.sets7d}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        An estimate from your logged sets: working sets count fully, warm-ups 30%, and load fades by about 60% a day. Stretching and foam rolling don’t add load. Use it as a guide alongside how you feel.
      </p>
    </div>
  );
}

/** Compact daily card for Today. */
export function MuscleRecoveryCard() {
  const { model, isLoading, error } = useMuscleRecovery();
  if (isLoading || error || !model) return null;
  const values = Object.fromEntries(MUSCLES.map((m) => [m, model.muscles[m].fatigue])) as Record<Muscle, number>;
  const loaded = model.mostLoaded.slice(0, 3).map((m) => MUSCLE_LABEL[m]);
  const ready = model.suggested.slice(0, 3).map((m) => MUSCLE_LABEL[m]);
  return (
    <Link href="/recovery" className="block rounded-2xl bg-card p-4 active:opacity-80">
      <div className="flex gap-3">
        <div className="flex w-28 shrink-0 gap-1">
          <BodyFigure side="front" values={values} label="Front muscles" className="max-h-36" />
          <BodyFigure side="back" values={values} label="Back muscles" className="max-h-36" />
        </div>
        <div className="min-w-0 flex-1 text-sm">
          <div className="flex items-start justify-between">
            <p className="font-semibold">Muscle recovery</p>
            <ChevronRight className="size-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-muted-foreground">
            <span className="font-semibold text-foreground tabular">{model.freshCount}/{MUSCLES.length}</span> fresh ·{" "}
            {model.daysSinceLastWorkout == null ? "no workouts yet" : model.daysSinceLastWorkout === 0 ? "trained today" : `${model.daysSinceLastWorkout} d since last workout`}
          </p>
          {loaded.length > 0 && <p className="mt-2"><span className="text-muted-foreground">Recovering: </span>{loaded.join(", ")}</p>}
          {ready.length > 0 && <p className="mt-1"><span className="text-muted-foreground">Ready: </span>{ready.join(", ")}</p>}
        </div>
      </div>
    </Link>
  );
}
