"use client";
import { Check, Plus, X } from "lucide-react";
import { DurationInput, NumInput } from "./num-input";
import { displayToMeters, formatDuration, metersToDisplay, type DistanceUnit } from "@/lib/units";
import { uid } from "@/lib/workout/store";
import type { WorkoutDraft } from "@/lib/workout/types";
import { cn } from "@/lib/utils";

type Update = (fn: (d: WorkoutDraft) => WorkoutDraft) => void;

/** Splits / intervals for running and cycling: one "interval" block, each row a split. */
export function IntervalEditor({ draft, update, unit, label }: { draft: WorkoutDraft; update: Update; unit: DistanceUnit; label: string }) {
  const block = draft.blocks.find((b) => b.kind === "interval");
  const ensure = (d: WorkoutDraft) => {
    let b = d.blocks.find((x) => x.kind === "interval");
    if (!b) {
      b = { id: uid(), name: label, kind: "interval", meta: {}, sets: [] };
      d.blocks.push(b);
    }
    return b;
  };
  return (
    <div className="rounded-2xl bg-card p-3">
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{label}</h3>
      {block && block.sets.length > 0 && (
        <div className="grid grid-cols-[2rem_1fr_1fr_4rem_2.75rem_1.5rem] gap-1.5 text-[11px] font-semibold uppercase text-muted-foreground">
          <span>#</span><span className="text-center">Dist ({unit})</span><span className="text-center">Time</span><span className="text-center">Pace</span><span /><span />
        </div>
      )}
      <div className="mt-1 space-y-1.5">
        {block?.sets.map((s, i) => {
          const pace = s.durationS && s.distanceM ? s.durationS / metersToDisplay(s.distanceM, unit, 6) : null;
          return (
            <div key={s.id} className={cn("grid grid-cols-[2rem_1fr_1fr_4rem_2.75rem_1.5rem] items-center gap-1.5 rounded-xl", s.completedAt && "bg-primary/10")}>
              <span className="text-sm font-bold">{i + 1}</span>
              <NumInput ariaLabel="Distance" value={s.distanceM != null ? metersToDisplay(s.distanceM, unit) : null} onChange={(v) => update((d) => { ensure(d).sets[i].distanceM = v == null ? null : displayToMeters(v, unit); return d; })} />
              <DurationInput ariaLabel="Time" value={s.durationS} onChange={(v) => update((d) => { ensure(d).sets[i].durationS = v; return d; })} />
              <span className="text-center text-xs tabular text-muted-foreground">{pace ? `${formatDuration(pace)}/${unit}` : "—"}</span>
              <button type="button" aria-label="Complete" onClick={() => update((d) => { const x = ensure(d).sets[i]; x.completedAt = x.completedAt ? null : new Date().toISOString(); return d; })} className={cn("flex h-11 items-center justify-center rounded-xl", s.completedAt ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")}>
                <Check className="size-5" strokeWidth={3} />
              </button>
              <button type="button" aria-label="Delete" onClick={() => update((d) => { ensure(d).sets.splice(i, 1); return d; })} className="text-muted-foreground/60"><X className="size-4" /></button>
            </div>
          );
        })}
      </div>
      <button type="button" onClick={() => update((d) => { const b = ensure(d); const last = b.sets.at(-1); b.sets.push({ id: uid(), type: "working", distanceM: last?.distanceM ?? null, durationS: null, completedAt: null }); return d; })} className="mt-2 flex h-10 w-full items-center justify-center gap-1 rounded-xl bg-secondary text-sm font-semibold">
        <Plus className="size-4" /> Add {label.toLowerCase().replace(/s$/, "")}
      </button>
    </div>
  );
}
