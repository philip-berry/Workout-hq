"use client";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useDraft, useDraftSync } from "@/hooks/use-draft";
import { draftStore } from "@/lib/workout/store";

/** Background sync for the active draft, mounted once in the app layout. */
export function DraftSyncer({ userId }: { userId: string }) {
  const { draft } = useDraft(userId);
  const { pending, syncing } = useDraftSync(userId, draft);
  const qc = useQueryClient();
  useEffect(() => {
    // a finished workout that has fully synced can leave the device
    if (draft && draft.status === "finished" && !pending && !syncing && draft.mode === "live") {
      draftStore.clear(userId);
      void qc.invalidateQueries();
    }
  }, [draft, pending, syncing, userId, qc]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);
  return null;
}
