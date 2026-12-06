"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check, Link2, MoreHorizontal, Plus, Trash2, Trophy, X } from "lucide-react";
import { DropdownLite } from "@/components/workouts/dropdown-lite";
import { ExercisePicker } from "./exercise-picker";
import { DurationInput, NumInput } from "./num-input";
import { fetchExerciseHistory } from "@/lib/data/queries";
import { computeRecords, detectPrs, type HistoricalSet } from "@/lib/analytics/strength";
import { displayToKg, kgToDisplay, formatDuration, type UnitPrefs } from "@/lib/units";
import { uid } from "@/lib/workout/store";
import type { DraftBlock, DraftSet, SetType, WorkoutDraft } from "@/lib/workout/types";
import { cn } from "@/lib/utils";

type Update = (fn: (d: WorkoutDraft) => WorkoutDraft) => void;

export function newSet(prev?: DraftSet, type: SetType = "working"): DraftSet {
  return {
    id: uid(),
    type: prev?.type === "warmup" && type === "working" ? "working" : type,
    reps: prev?.reps ?? null,
    weightKg: prev?.weightKg ?? null,
    durationS: prev?.durationS ?? null,
    distanceM: null,
    rpe: null,
    side: prev?.side ?? null,
    completedAt: null,
  };
}

export function StrengthEditor({ draft, update, units }: { draft: WorkoutDraft; update: Update; units: UnitPrefs }) {
  const [picker, setPicker] = useState(false);
  return (
    <div className="space-y-4">
      {draft.blocks.map((b, i) => (
        <ExerciseCard key={b.id} block={b} index={i} count={draft.blocks.length} draft={draft} update={update} units={units} />
      ))}
      <button type="button" onClick={() => setPicker(true)} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border border-dashed text-base font-semibold text-primary">
        <Plus className="size-5" /> Add exercise
      </button>
      <ExercisePicker
        open={picker}
        onOpenChange={setPicker}
        onPick={(ex) =>
          update((d) => {
            d.blocks.push({
              id: uid(),
              name: ex.name,
              kind: ex.kind,
              meta: { muscles: ex.muscles ?? [], equipment: ex.equipment ?? null, unilateral: !!ex.unilateral },
              sets: [newSet()],
            });
            return d;
          })
        }
      />
    </div>
  );
}

function useHistory(name: string, excludeId: string) {
  return useQuery({
    queryKey: ["exercise-history", name.toLowerCase()],
    queryFn: () => fetchExerciseHistory(name, { excludeActivityId: excludeId }),
    staleTime: 600_000,
    enabled: !!name,
  });
}

function ExerciseCard({ block, index, count, draft, update, units }: { block: DraftBlock; index: number; count: number; draft: WorkoutDraft; update: Update; units: UnitPrefs }) {
  const hist = useHistory(block.name, draft.id);
  const { lastSession, records } = useMemo(() => {
    const rows = hist.data ?? [];
    const lastDate = rows[0]?.started_at;
    const lastSession = rows.filter((r) => r.started_at === lastDate).sort((a, b) => a.position - b.position);
    const h: HistoricalSet[] = rows.map((r) => ({
      weightKg: r.weight_kg,
      reps: r.reps,
      type: ((r.metrics?.set_type as SetType) ?? (r.metrics?.is_warmup ? "warmup" : "working")),
      date: r.started_at,
    }));
    return { lastSession, records: computeRecords(h) };
  }, [hist.data]);

  const mut = (fn: (b: DraftBlock, d: WorkoutDraft) => void) =>
    update((d) => {
      const b = d.blocks.find((x) => x.id === block.id);
      if (b) fn(b, d);
      return d;
    });

  const isTimed = block.kind === "timed";
  const weightLabel = block.kind === "assisted" ? `Assist ${units.weight}` : block.kind === "bodyweight" ? `+${units.weight}` : units.weight;
  const workingPrev = lastSession.filter((s) => !(s.metrics?.set_type === "warmup" || s.metrics?.is_warmup));
  const supersetted = !!block.supersetGroup;

  return (
    <div className={cn("rounded-2xl bg-card p-3", supersetted && "border-l-4 border-primary")}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold">{block.name}</h3>
          <p className="text-xs text-muted-foreground">
            <span className="capitalize">{block.kind}</span>
            {supersetted && " · superset"}
            {records.maxWeightKg != null && block.kind === "weighted" && ` · best ${kgToDisplay(records.maxWeightKg, units.weight)} ${units.weight}`}
          </p>
        </div>
        <DropdownLite
          trigger={<MoreHorizontal className="size-5" />}
          label="Exercise options"
          items={[
            { label: "Move up", icon: ArrowUp, disabled: index === 0, onSelect: () => update((d) => { const [x] = d.blocks.splice(index, 1); d.blocks.splice(index - 1, 0, x); return d; }) },
            { label: "Move down", icon: ArrowDown, disabled: index === count - 1, onSelect: () => update((d) => { const [x] = d.blocks.splice(index, 1); d.blocks.splice(index + 1, 0, x); return d; }) },
            {
              label: supersetted ? "Remove from superset" : "Superset with next",
              icon: Link2,
              disabled: !supersetted && index === count - 1,
              onSelect: () =>
                update((d) => {
                  const b = d.blocks[index];
                  if (b.supersetGroup) {
                    const g = b.supersetGroup;
                    b.supersetGroup = null;
                    const rest = d.blocks.filter((x) => x.supersetGroup === g);
                    if (rest.length === 1) rest[0].supersetGroup = null;
                  } else {
                    const g = d.blocks[index + 1].supersetGroup ?? uid();
                    b.supersetGroup = g;
                    d.blocks[index + 1].supersetGroup = g;
                  }
                  return d;
                }),
            },
            { label: "Remove exercise", icon: Trash2, destructive: true, onSelect: () => { if (confirm(`Remove ${block.name}?`)) update((d) => { d.blocks = d.blocks.filter((x) => x.id !== block.id); return d; }); } },
          ]}
        />
      </div>

      <div className="grid grid-cols-[2.25rem_1fr_4.75rem_3.75rem_2.75rem_1.75rem] items-center gap-1.5 px-0.5 text-[11px] font-semibold uppercase text-muted-foreground">
        <span className="text-center">Set</span>
        <span>Previous</span>
        <span className="text-center">{isTimed ? "Time" : weightLabel}</span>
        <span className="text-center">{isTimed ? "" : "Reps"}</span>
        <span />
        <span />
      </div>

      <div className="mt-1 space-y-1.5">
        {block.sets.map((s, si) => {
          const workingIdx = block.sets.slice(0, si + 1).filter((x) => x.type !== "warmup").length - 1;
          const prev = s.type === "warmup" ? undefined : workingPrev[workingIdx];
          const prs = s.completedAt ? detectPrs({ ...s, kind: block.kind }, records) : [];
          return (
            <div key={s.id} className={cn("grid grid-cols-[2.25rem_1fr_4.75rem_3.75rem_2.75rem_1.75rem] items-center gap-1.5 rounded-xl px-0.5 py-0.5", s.completedAt && "bg-primary/10")}>
              <button
                type="button"
                aria-label={`Set ${si + 1} type: ${s.type}. Tap to change.`}
                onClick={() => mut((b) => { const x = b.sets[si]; x.type = x.type === "warmup" ? "working" : x.type === "working" ? "drop" : x.type === "drop" ? "failure" : "warmup"; })}
                className={cn("h-11 rounded-lg text-sm font-bold", s.type === "warmup" ? "text-amber-400" : s.type === "drop" ? "text-sky-400" : s.type === "failure" ? "text-red-400" : "")}
              >
                {s.type === "warmup" ? "W" : s.type === "drop" ? "D" : s.type === "failure" ? "F" : workingIdx + 1}
              </button>
              <button
                type="button"
                disabled={!prev}
                onClick={() => prev && mut((b) => { const x = b.sets[si]; x.weightKg = prev.weight_kg; x.reps = prev.reps; x.durationS = prev.duration_seconds; })}
                className="truncate text-left text-sm text-muted-foreground"
                aria-label="Copy previous performance"
              >
                {prev ? (isTimed ? formatDuration(prev.duration_seconds) : `${prev.weight_kg != null ? kgToDisplay(prev.weight_kg, units.weight) : "—"} × ${prev.reps ?? "—"}`) : "—"}
                {prs.length > 0 && (
                  <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-amber-400/20 px-1 text-[10px] font-bold text-amber-300">
                    <Trophy className="size-3" /> PR
                  </span>
                )}
              </button>
              {isTimed ? (
                <DurationInput ariaLabel="Duration" value={s.durationS} onChange={(v) => mut((b) => { b.sets[si].durationS = v; })} className="col-span-2" />
              ) : (
                <>
                  <NumInput
                    ariaLabel={weightLabel}
                    value={s.weightKg != null ? kgToDisplay(s.weightKg, units.weight, 2) : null}
                    onChange={(v) => mut((b) => { b.sets[si].weightKg = v == null ? null : displayToKg(v, units.weight); })}
                  />
                  <NumInput ariaLabel="Reps" integer value={s.reps} onChange={(v) => mut((b) => { b.sets[si].reps = v; })} />
                </>
              )}
              <button
                type="button"
                aria-label={s.completedAt ? "Mark set incomplete" : "Complete set"}
                aria-pressed={!!s.completedAt}
                onClick={() =>
                  update((d) => {
                    const b = d.blocks.find((x) => x.id === block.id)!;
                    const x = b.sets[si];
                    x.completedAt = x.completedAt ? null : new Date().toISOString();
                    if (x.completedAt && d.mode === "live" && d.restDefaultS > 0) {
                      // in a superset, rest only after the last exercise of the group
                      const g = b.supersetGroup;
                      const groupBlocks = g ? d.blocks.filter((y) => y.supersetGroup === g) : [b];
                      if (groupBlocks.at(-1)?.id === b.id) d.rest = { startedAt: x.completedAt, durationS: d.restDefaultS };
                    }
                    return d;
                  })
                }
                className={cn("flex h-11 items-center justify-center rounded-xl", s.completedAt ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")}
              >
                <Check className="size-5" strokeWidth={3} />
              </button>
              <button type="button" aria-label="Delete set" onClick={() => mut((b) => { b.sets.splice(si, 1); })} className="flex h-11 items-center justify-center text-muted-foreground/60">
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => mut((b) => { b.sets.push(newSet(b.sets.at(-1))); })} className="h-11 flex-1 rounded-xl bg-secondary text-sm font-semibold">
          + Add set
        </button>
        <button type="button" onClick={() => mut((b) => { b.sets.unshift(newSet(undefined, "warmup")); })} className="h-11 rounded-xl bg-secondary px-3 text-sm font-semibold text-amber-400">
          + Warm-up
        </button>
      </div>
      <textarea
        placeholder="Exercise notes"
        value={block.notes ?? ""}
        onChange={(e) => mut((b) => { b.notes = e.target.value || null; })}
        rows={1}
        className="mt-2 w-full resize-none rounded-xl bg-transparent px-1 py-1 text-sm text-muted-foreground outline-none placeholder:text-muted-foreground/50 focus:bg-secondary/50"
      />
    </div>
  );
}
