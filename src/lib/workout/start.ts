import type { z } from "zod";
import type { templateStructureSchema } from "@/lib/validation/schemas";
import { setRowsToBlocks } from "./mapping";
import { uid } from "./store";
import type { ActivitySetRow, DraftBlock } from "./types";

/** Repeat a previous workout: same exercises & targets, nothing marked complete, fresh ids. */
export function blocksForRepeat(rows: ActivitySetRow[]): DraftBlock[] {
  return setRowsToBlocks(rows).map((b) => ({
    ...b,
    id: uid(),
    supersetGroup: b.supersetGroup ? `ss-${b.supersetGroup}` : null,
    sets: b.sets.map((s) => ({ ...s, id: uid(), completedAt: null, rpe: null })),
  }));
}

export function blocksFromStructure(structure: z.infer<typeof templateStructureSchema>): DraftBlock[] {
  return structure.blocks.map((b) => ({
    id: uid(),
    name: b.name,
    kind: b.kind,
    meta: { ...b.meta, planned: true },
    notes: b.notes ?? null,
    sets: (b.target_sets.length ? b.target_sets : [{ type: "working" as const }]).map((t) => ({
      id: uid(),
      type: t.type ?? "working",
      reps: t.reps ?? null,
      weightKg: t.weight_kg ?? null,
      durationS: t.duration_seconds ?? null,
      distanceM: t.distance_m ?? null,
      completedAt: null,
    })),
  }));
}

/** Template structure from a finished workout (targets = what was done). */
export function structureFromBlocks(blocks: DraftBlock[]): z.infer<typeof templateStructureSchema> {
  return {
    blocks: blocks.map((b) => ({
      name: b.name,
      kind: b.kind,
      meta: Object.fromEntries(Object.entries(b.meta).filter(([k]) => k !== "planned")),
      notes: b.notes ?? null,
      target_sets: b.sets.map((s) => ({
        type: s.type,
        reps: s.reps ?? null,
        weight_kg: s.weightKg ?? null,
        duration_seconds: s.durationS ?? null,
        distance_m: s.distanceM ?? null,
      })),
    })),
  };
}
