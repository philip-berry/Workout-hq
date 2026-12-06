"use client";
import { useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DurationInput, NumInput } from "./num-input";
import { SWIM_KINDS, SWIM_PHASES, SWIM_STROKES } from "@/lib/exercises/library";
import { pacePer100, swimTotals } from "@/lib/analytics/swim";
import { formatDuration, metersToSwim, swimToMeters, type SwimUnit } from "@/lib/units";
import { uid } from "@/lib/workout/store";
import type { DraftBlock, WorkoutDraft } from "@/lib/workout/types";
import { cn } from "@/lib/utils";

type Update = (fn: (d: WorkoutDraft) => WorkoutDraft) => void;

export function SwimEditor({ draft, update, defaultUnit }: { draft: WorkoutDraft; update: Update; defaultUnit: SwimUnit }) {
  const poolUnit = (draft.metrics.pool_unit as SwimUnit) ?? defaultUnit;
  const poolLength = (draft.metrics.pool_length as number) ?? 25;
  const [adding, setAdding] = useState(false);
  const reps = draft.blocks.filter((b) => b.kind === "swim").flatMap((b) => b.sets);
  const live = draft.mode === "live";
  const t = swimTotals(reps, { completedOnly: live });
  const planned = swimTotals(reps).distanceM;
  const pace = pacePer100(t.timedS, t.timedDistanceM, poolUnit);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-card p-3">
          <p className="text-xs text-muted-foreground">{live ? "Swum" : "Distance"}</p>
          <p className="text-2xl font-bold tabular">{metersToSwim(t.distanceM, poolUnit)}<span className="ml-1 text-sm text-muted-foreground">{poolUnit}</span></p>
          {live && planned > t.distanceM && <p className="text-xs text-muted-foreground">of {metersToSwim(planned, poolUnit)}</p>}
        </div>
        <div className="rounded-2xl bg-card p-3">
          <p className="text-xs text-muted-foreground">Pace /100{poolUnit}</p>
          <p className="text-2xl font-bold tabular">{pace ? formatDuration(pace) : "—"}</p>
          <p className="text-xs text-muted-foreground">timed reps only</p>
        </div>
        <div className="rounded-2xl bg-card p-3">
          <p className="text-xs text-muted-foreground">Pool</p>
          <div className="mt-1 flex items-center gap-1">
            <NumInput ariaLabel="Pool length" integer value={poolLength} onChange={(v) => update((d) => { d.metrics.pool_length = v ?? 25; return d; })} className="h-9 w-12 px-1" />
            <button type="button" onClick={() => update((d) => { d.metrics.pool_unit = poolUnit === "yd" ? "m" : "yd"; return d; })} className="h-9 rounded-lg bg-secondary px-2 text-sm font-semibold">
              {poolUnit}
            </button>
          </div>
        </div>
      </div>

      {SWIM_PHASES.map((phase) => {
        const blocks = draft.blocks.filter((b) => b.kind === "swim" && (b.meta.phase ?? "Main set") === phase);
        if (!blocks.length) return null;
        return (
          <div key={phase}>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{phase}</h3>
            <div className="space-y-3">
              {blocks.map((b) => (
                <SegmentCard key={b.id} block={b} update={update} poolUnit={poolUnit} live={live} />
              ))}
            </div>
          </div>
        );
      })}

      <button type="button" onClick={() => setAdding(true)} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border border-dashed text-base font-semibold text-primary">
        <Plus className="size-5" /> Add set
      </button>
      <AddSegmentSheet open={adding} onOpenChange={setAdding} poolUnit={poolUnit} poolLength={poolLength} onAdd={(b) => update((d) => { d.blocks.push(b); d.metrics.pool_unit = poolUnit; d.metrics.pool_length = poolLength; return d; })} />
    </div>
  );
}

function SegmentCard({ block, update, poolUnit, live }: { block: DraftBlock; update: Update; poolUnit: SwimUnit; live: boolean }) {
  const m = block.meta as { reps?: number; distance_display?: number; interval_s?: number | null; stroke?: string; swim_kind?: string; pool_unit?: SwimUnit };
  const mut = (fn: (b: DraftBlock) => void) => update((d) => { const b = d.blocks.find((x) => x.id === block.id); if (b) fn(b); return d; });
  const done = block.sets.filter((s) => s.completedAt).length;
  return (
    <div className="rounded-2xl bg-card p-3">
      <div className="mb-2 flex items-start justify-between">
        <div>
          <p className="text-lg font-semibold tabular">
            {block.sets.length} × {m.distance_display ?? "?"}
            <span className="ml-1 text-sm text-muted-foreground">{m.pool_unit ?? poolUnit}</span> {block.name}
          </p>
          <p className="text-xs text-muted-foreground">
            {m.interval_s ? `on ${formatDuration(m.interval_s)}` : "no interval"}
            {live && ` · ${done}/${block.sets.length} done`}
          </p>
        </div>
        <button type="button" aria-label="Remove set" onClick={() => confirm("Remove this set?") && update((d) => { d.blocks = d.blocks.filter((x) => x.id !== block.id); return d; })} className="flex size-10 items-center justify-center text-muted-foreground">
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-[2rem_1fr_2.75rem] items-center gap-1.5 text-[11px] font-semibold uppercase text-muted-foreground">
        <span className="text-center">#</span>
        <span className="text-center">Actual time</span>
        <span />
      </div>
      <div className="mt-1 space-y-1.5">
        {block.sets.map((s, i) => (
          <div key={s.id} className={cn("grid grid-cols-[2rem_1fr_2.75rem] items-center gap-1.5 rounded-xl", s.completedAt && "bg-primary/10")}>
            <span className="text-center text-sm font-bold">{i + 1}</span>
            <DurationInput ariaLabel={`Rep ${i + 1} time`} value={s.durationS} onChange={(v) => mut((b) => { b.sets[i].durationS = v; })} placeholder={m.interval_s ? `≤ ${formatDuration(m.interval_s)}` : "m:ss"} />
            <button
              type="button"
              aria-label={s.completedAt ? "Mark rep incomplete" : "Complete rep"}
              onClick={() => mut((b) => { b.sets[i].completedAt = b.sets[i].completedAt ? null : new Date().toISOString(); })}
              className={cn("flex h-11 items-center justify-center rounded-xl", s.completedAt ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")}
            >
              <Check className="size-5" strokeWidth={3} />
            </button>
          </div>
        ))}
      </div>
      {live && done < block.sets.length && (
        <button type="button" onClick={() => mut((b) => { const now = new Date().toISOString(); b.sets.forEach((s) => (s.completedAt ??= now)); })} className="mt-2 h-10 w-full rounded-xl bg-secondary text-sm font-semibold">
          Complete all
        </button>
      )}
    </div>
  );
}

function Chips<T extends string>({ value, options, onChange }: { value: T; options: readonly T[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onChange(o)} className={cn("h-10 rounded-full px-3.5 text-sm font-medium", value === o ? "bg-primary text-primary-foreground" : "bg-secondary")}>
          {o}
        </button>
      ))}
    </div>
  );
}

function AddSegmentSheet({ open, onOpenChange, poolUnit, poolLength, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; poolUnit: SwimUnit; poolLength: number; onAdd: (b: DraftBlock) => void }) {
  const [phase, setPhase] = useState<(typeof SWIM_PHASES)[number]>("Main set");
  const [reps, setReps] = useState<number | null>(4);
  const [dist, setDist] = useState<number | null>(100);
  const [stroke, setStroke] = useState<(typeof SWIM_STROKES)[number]>("Freestyle");
  const [kind, setKind] = useState<(typeof SWIM_KINDS)[number]>("Swim");
  const [interval, setInterval] = useState<number | null>(null);
  const valid = !!reps && reps > 0 && reps <= 100 && !!dist && dist > 0;
  const lengths = dist ? dist / poolLength : 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-3xl pb-safe">
        <SheetHeader>
          <SheetTitle>Add swim set</SheetTitle>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-8">
          <Chips value={phase} options={SWIM_PHASES} onChange={setPhase} />
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Repeats</span>
              <NumInput ariaLabel="Repeats" integer value={reps} onChange={setReps} className="h-14 text-2xl" />
            </label>
            <span className="pb-4 text-2xl font-semibold text-muted-foreground">×</span>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Distance ({poolUnit})</span>
              <NumInput ariaLabel="Distance per repeat" integer value={dist} onChange={setDist} className="h-14 text-2xl" />
            </label>
          </div>
          {dist != null && !Number.isInteger(lengths) && <p className="text-xs text-amber-400">Not a whole number of {poolLength}{poolUnit} lengths.</p>}
          <div>
            <span className="mb-1 block text-sm font-medium">Stroke</span>
            <Chips value={stroke} options={SWIM_STROKES} onChange={setStroke} />
          </div>
          <div>
            <span className="mb-1 block text-sm font-medium">Type</span>
            <Chips value={kind} options={SWIM_KINDS} onChange={setKind} />
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Send-off interval (optional)</span>
            <DurationInput ariaLabel="Interval" value={interval} onChange={setInterval} placeholder="e.g. 1:30" />
          </label>
          <button
            type="button"
            disabled={!valid}
            onClick={() => {
              const distanceM = swimToMeters(dist!, poolUnit);
              onAdd({
                id: uid(),
                name: kind === "Swim" ? stroke : `${stroke} ${kind.toLowerCase()}`,
                kind: "swim",
                meta: { phase, stroke, swim_kind: kind, reps, distance_display: dist, pool_unit: poolUnit, interval_s: interval },
                sets: Array.from({ length: reps! }, () => ({ id: uid(), type: "working" as const, distanceM, durationS: null, completedAt: null })),
              });
              onOpenChange(false);
            }}
            className="h-14 w-full rounded-2xl bg-primary text-lg font-semibold text-primary-foreground disabled:opacity-40"
          >
            Add {reps ?? 0} × {dist ?? 0} {stroke}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
