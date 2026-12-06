"use client";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { useUser } from "@/components/providers";
import { draftStore, newDraft } from "@/lib/workout/store";
import type { AnyCategory } from "@/lib/activities/categories";
import type { DraftBlock } from "@/lib/workout/types";

export function useStartWorkout() {
  const { user, prefs } = useUser();
  const router = useRouter();
  return useCallback(
    (opts: { category: AnyCategory; mode?: "live" | "manual"; title?: string; blocks?: DraftBlock[]; metrics?: Record<string, unknown>; plannedWorkoutId?: string | null }) => {
      const existing = draftStore.get(user.id);
      if (existing) {
        const resume = confirm(`"${existing.title}" is still open. OK to resume it, Cancel to discard it and start the new one.`);
        if (resume) return router.push("/workout");
        if (!confirm("Discard the open workout? Anything already synced remains in History.")) return;
      }
      const metrics = { ...(opts.metrics ?? {}) };
      if (opts.category === "Swimming") metrics.pool_unit ??= prefs.units.swim;
      if (opts.category === "Swimming") metrics.pool_length ??= 25;
      draftStore.set(
        user.id,
        newDraft({
          userId: user.id,
          category: opts.category,
          title: opts.title,
          mode: opts.mode ?? "live",
          blocks: opts.blocks,
          metrics,
          plannedWorkoutId: opts.plannedWorkoutId,
          restDefaultS: prefs.restDefaultS,
        }),
      );
      router.push("/workout");
    },
    [user.id, prefs, router],
  );
}
