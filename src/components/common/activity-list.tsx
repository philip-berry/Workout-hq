"use client";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { CategoryDot, fmt } from "./ui-bits";
import { formatDay, formatTime } from "@/lib/dates";
import { formatDuration, metersToDisplay, metersToSwim, type UnitPrefs } from "@/lib/units";
import type { ActivityRow } from "@/lib/workout/types";

export function activitySubtitle(a: ActivityRow, units: UnitPrefs): string {
  const m = a.metrics ?? {};
  const parts: string[] = [];
  if (a.duration_seconds != null) parts.push(formatDuration(a.duration_seconds));
  const n = (k: string) => (typeof m[k] === "number" ? (m[k] as number) : null);
  if (a.category === "Swimming" && n("total_distance_m")) parts.push(`${fmt(metersToSwim(n("total_distance_m")!, units.swim))} ${units.swim}`);
  if ((a.category === "Running" || a.category === "Cycling") && n("distance_m")) parts.push(`${fmt(metersToDisplay(n("distance_m")!, units.distance), 2)} ${units.distance}`);
  if (a.category === "Golf" && n("score")) parts.push(`${n("score")}${n("holes") ? ` (${n("holes")})` : ""}`);
  if (!a.completed) parts.push("in progress");
  return parts.join(" · ");
}

export function ActivityList({ items, units, tz, showDate = true }: { items: ActivityRow[]; units: UnitPrefs; tz: string; showDate?: boolean }) {
  return (
    <ul className="divide-y overflow-hidden rounded-2xl bg-card">
      {items.map((a) => (
        <li key={a.id}>
          <Link href={`/history/${a.id}`} className="flex items-center gap-3 px-3 py-3 active:bg-secondary">
            <CategoryDot category={a.category} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{a.title ?? a.category}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {showDate ? `${formatDay(a.started_at, tz)} · ${formatTime(a.started_at, tz)}` : formatTime(a.started_at, tz)}
                {activitySubtitle(a, units) && ` · ${activitySubtitle(a, units)}`}
              </span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
