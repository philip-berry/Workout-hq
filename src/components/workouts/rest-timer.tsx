"use client";
import { useEffect, useRef } from "react";
import { useTick } from "@/hooks/use-draft";
import { formatDuration } from "@/lib/units";
import { restRemaining } from "@/lib/workout/timer";
import type { WorkoutDraft } from "@/lib/workout/types";
import { cn } from "@/lib/utils";

type Update = (fn: (d: WorkoutDraft) => WorkoutDraft) => void;

export function RestTimer({ draft, update }: { draft: WorkoutDraft; update: Update }) {
  const now = useTick(250, !!draft.rest);
  const remaining = restRemaining(draft.rest, now);
  const notified = useRef<string | null>(null);
  useEffect(() => {
    if (remaining != null && remaining <= 0 && draft.rest && notified.current !== draft.rest.startedAt) {
      notified.current = draft.rest.startedAt;
      try { navigator.vibrate?.([200, 100, 200]); } catch {}
    }
  }, [remaining, draft.rest]);
  if (!draft.rest || remaining == null) return null;
  const done = remaining <= 0;
  const pct = Math.min(100, Math.max(0, (1 - remaining / draft.rest.durationS) * 100));
  return (
    <div className={cn("relative overflow-hidden rounded-2xl p-3", done ? "bg-primary text-primary-foreground" : "bg-secondary")}>
      {!done && <div className="absolute inset-y-0 left-0 bg-primary/20" style={{ width: `${pct}%` }} />}
      <div className="relative flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase">{done ? "Rest complete" : "Rest"}</p>
          <p className="font-mono text-3xl font-bold tabular">{done ? `+${formatDuration(-remaining)}` : formatDuration(remaining)}</p>
        </div>
        <div className="flex gap-1.5">
          {!done && (
            <>
              <button type="button" onClick={() => update((d) => { if (d.rest) d.rest.durationS = Math.max(0, d.rest.durationS - 15); return d; })} className="h-11 rounded-xl bg-background/40 px-3 font-semibold">−15</button>
              <button type="button" onClick={() => update((d) => { if (d.rest) d.rest.durationS += 15; return d; })} className="h-11 rounded-xl bg-background/40 px-3 font-semibold">+15</button>
            </>
          )}
          <button type="button" onClick={() => update((d) => { d.rest = null; return d; })} className="h-11 rounded-xl bg-background/40 px-3 font-semibold">{done ? "Dismiss" : "Skip"}</button>
        </div>
      </div>
    </div>
  );
}
