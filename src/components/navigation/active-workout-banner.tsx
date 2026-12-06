"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Timer } from "lucide-react";
import { useDraft, useTick } from "@/hooks/use-draft";
import { formatDuration } from "@/lib/units";
import { elapsedSeconds } from "@/lib/workout/timer";

export function ActiveWorkoutBanner({ userId }: { userId: string }) {
  const { draft } = useDraft(userId);
  const path = usePathname();
  const now = useTick(1000, !!draft);
  if (!draft || path.startsWith("/workout")) return null;
  const secs =
    draft.mode === "live"
      ? elapsedSeconds(draft.startedAt, { now, pausedAt: draft.pausedAt, pausedSeconds: draft.pausedSeconds })
      : null;
  return (
    <Link
      href="/workout"
      className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-2xl items-center justify-between rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-lg"
    >
      <span className="flex items-center gap-2 font-semibold">
        <Timer className="size-5" />
        {draft.mode === "live" ? (draft.status === "paused" ? "Paused" : "In progress") : draft.mode === "edit" ? "Editing" : "Draft"} · {draft.title}
      </span>
      {secs != null && <span className="tabular font-mono text-sm">{formatDuration(secs)}</span>}
    </Link>
  );
}
