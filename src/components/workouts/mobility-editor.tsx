"use client";
import { useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DurationInput, NumInput } from "./num-input";
import { MOBILITY_AREAS, MOBILITY_LIBRARY } from "@/lib/exercises/library";
import { uid } from "@/lib/workout/store";
import type { DraftBlock, DraftSet, WorkoutDraft } from "@/lib/workout/types";
import { cn } from "@/lib/utils";

type Update = (fn: (d: WorkoutDraft) => WorkoutDraft) => void;
const SIDES = ["both", "left", "right"] as const;

export function MobilityEditor({ draft, update }: { draft: WorkoutDraft; update: Update }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      {draft.blocks.map((b) => (
        <MobilityCard key={b.id} block={b} update={update} />
      ))}
      <button type="button" onClick={() => setOpen(true)} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border border-dashed text-base font-semibold text-primary">
        <Plus className="size-5" /> Add stretch or drill
      </button>
      <MobilityPicker open={open} onOpenChange={setOpen} onPick={(name, area, hold, unilateral) =>
        update((d) => {
          const mk = (side: DraftSet["side"]): DraftSet => ({ id: uid(), type: "working", reps: hold ? null : 10, durationS: hold ?? null, side, completedAt: null });
          d.blocks.push({ id: uid(), name, kind: "mobility", meta: { area, equipment: null }, sets: unilateral ? [mk("left"), mk("right")] : [mk("both")] });
          return d;
        })
      } />
    </div>
  );
}

function MobilityCard({ block, update }: { block: DraftBlock; update: Update }) {
  const mut = (fn: (b: DraftBlock) => void) => update((d) => { const b = d.blocks.find((x) => x.id === block.id); if (b) fn(b); return d; });
  return (
    <div className="rounded-2xl bg-card p-3">
      <div className="mb-2 flex items-start justify-between">
        <div>
          <h3 className="text-lg font-semibold">{block.name}</h3>
          <p className="text-xs text-muted-foreground">{String(block.meta.area ?? "")}</p>
        </div>
        <button type="button" aria-label="Remove" onClick={() => update((d) => { d.blocks = d.blocks.filter((x) => x.id !== block.id); return d; })} className="flex size-10 items-center justify-center text-muted-foreground">
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-[3.75rem_1fr_1fr_2.75rem_1.75rem] gap-1.5 text-[11px] font-semibold uppercase text-muted-foreground">
        <span>Side</span><span className="text-center">Reps</span><span className="text-center">Hold</span><span /><span />
      </div>
      <div className="mt-1 space-y-1.5">
        {block.sets.map((s, i) => (
          <div key={s.id} className={cn("grid grid-cols-[3.75rem_1fr_1fr_2.75rem_1.75rem] items-center gap-1.5 rounded-xl", s.completedAt && "bg-primary/10")}>
            <button type="button" onClick={() => mut((b) => { const cur = SIDES.indexOf((b.sets[i].side ?? "both") as (typeof SIDES)[number]); b.sets[i].side = SIDES[(cur + 1) % 3]; })} className="h-11 rounded-lg bg-secondary text-xs font-semibold capitalize">
              {s.side ?? "both"}
            </button>
            <NumInput ariaLabel="Reps" integer value={s.reps} onChange={(v) => mut((b) => { b.sets[i].reps = v; })} />
            <DurationInput ariaLabel="Hold" value={s.durationS} onChange={(v) => mut((b) => { b.sets[i].durationS = v; })} placeholder="0:30" />
            <button type="button" aria-label="Complete" onClick={() => mut((b) => { b.sets[i].completedAt = b.sets[i].completedAt ? null : new Date().toISOString(); })} className={cn("flex h-11 items-center justify-center rounded-xl", s.completedAt ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")}>
              <Check className="size-5" strokeWidth={3} />
            </button>
            <button type="button" aria-label="Delete set" onClick={() => mut((b) => { b.sets.splice(i, 1); })} className="text-muted-foreground/60">
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => mut((b) => { const last = b.sets.at(-1); b.sets.push({ id: uid(), type: "working", reps: last?.reps ?? null, durationS: last?.durationS ?? null, side: last?.side ?? "both", completedAt: null }); })} className="mt-2 h-10 w-full rounded-xl bg-secondary text-sm font-semibold">
        + Add set
      </button>
    </div>
  );
}

function MobilityPicker({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; onPick: (name: string, area: string, hold: number | undefined, unilateral: boolean) => void }) {
  const [area, setArea] = useState<string>("Hips");
  const [custom, setCustom] = useState("");
  const [unilateral, setUnilateral] = useState(true);
  const pick = (n: string, hold?: number) => { onPick(n, area, hold, unilateral); onOpenChange(false); setCustom(""); };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-3xl pb-safe">
        <SheetHeader><SheetTitle>Add mobility</SheetTitle></SheetHeader>
        <div className="space-y-3 px-4 pb-8">
          <div className="flex flex-wrap gap-1.5">
            {MOBILITY_AREAS.map((a) => (
              <button key={a} type="button" onClick={() => setArea(a)} className={cn("h-9 rounded-full px-3 text-sm", area === a ? "bg-primary text-primary-foreground" : "bg-secondary")}>{a}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={unilateral} onChange={(e) => setUnilateral(e.target.checked)} className="size-5" /> Track left and right separately
          </label>
          <div className="flex gap-2">
            <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Custom stretch or drill" className="h-11 flex-1 rounded-xl border border-input bg-transparent px-3 outline-none focus:border-ring" />
            <button type="button" disabled={!custom.trim()} onClick={() => pick(custom.trim())} className="h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-40">Add</button>
          </div>
          {MOBILITY_LIBRARY.filter((m) => m.area === area).map((m) => (
            <button key={m.name} type="button" onClick={() => pick(m.name, m.hold)} className="flex w-full items-center justify-between border-b py-3 text-left">
              <span className="font-medium">{m.name}</span>
              <span className="text-xs text-muted-foreground">{m.hold ? `${m.hold}s hold` : "reps"}</span>
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
