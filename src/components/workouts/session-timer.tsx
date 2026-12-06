"use client";
import { Play, Square } from "lucide-react";
import { useTick } from "@/hooks/use-draft";
import { formatDuration } from "@/lib/units";
import { uid } from "@/lib/workout/store";
import type { WorkoutDraft } from "@/lib/workout/types";

type Update = (fn: (d: WorkoutDraft) => WorkoutDraft) => void;

/**
 * Dedicated sauna / steam timer. Rounds are stored as sets of a "round" block
 * (duration from start/end timestamps). Timestamps survive app suspension.
 */
export function SessionTimer({ draft, update }: { draft: WorkoutDraft; update: Update }) {
  const roundStart = draft.metrics.round_started_at as string | undefined;
  const now = useTick(500, !!roundStart);
  const block = draft.blocks.find((b) => b.kind === "round");
  const rounds = block?.sets ?? [];
  const current = roundStart ? Math.max(0, Math.floor((now - Date.parse(roundStart)) / 1000)) : null;
  const totalHeat = rounds.reduce((a, r) => a + (r.durationS ?? 0), 0) + (current ?? 0);
  const live = draft.mode === "live";

  const start = () => update((d) => { d.metrics.round_started_at = new Date().toISOString(); return d; });
  const stop = () =>
    update((d) => {
      const s = d.metrics.round_started_at as string | undefined;
      if (!s) return d;
      const end = new Date().toISOString();
      let b = d.blocks.find((x) => x.kind === "round");
      if (!b) { b = { id: uid(), name: "Round", kind: "round", meta: {}, sets: [] }; d.blocks.push(b); }
      b.sets.push({ id: uid(), type: "working", durationS: Math.round((Date.parse(end) - Date.parse(s)) / 1000), completedAt: end });
      delete d.metrics.round_started_at;
      d.metrics.rounds = b.sets.length;
      return d;
    });

  return (
    <div className="rounded-3xl bg-card p-5 text-center">
      <p className="text-sm font-medium text-muted-foreground">{roundStart ? `Round ${rounds.length + 1}` : rounds.length ? `${rounds.length} round${rounds.length > 1 ? "s" : ""} complete` : "Ready"}</p>
      <p className="my-2 font-mono text-7xl font-bold tabular tracking-tight" aria-live="off">{formatDuration(current ?? 0)}</p>
      <p className="text-sm text-muted-foreground">Total time in heat {formatDuration(totalHeat)}</p>
      {live && (
        <button type="button" onClick={roundStart ? stop : start} className="mx-auto mt-5 flex h-16 w-full max-w-xs items-center justify-center gap-2 rounded-2xl bg-primary text-xl font-semibold text-primary-foreground">
          {roundStart ? <><Square className="size-6" /> End round</> : <><Play className="size-6" /> {rounds.length ? "Start next round" : "Start round"}</>}
        </button>
      )}
      {rounds.length > 0 && (
        <ol className="mt-4 space-y-1 text-left text-sm">
          {rounds.map((r, i) => (
            <li key={r.id} className="flex justify-between rounded-lg bg-secondary px-3 py-2">
              <span>Round {i + 1}</span>
              <span className="tabular">{formatDuration(r.durationS)}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-4 text-xs text-muted-foreground">Keep this screen open or return any time — the timer is based on timestamps, but iPhone may not show lock-screen alerts.</p>
    </div>
  );
}
