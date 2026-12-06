import { describe, expect, it } from "vitest";
import { setsByActivity, summarize } from "@/lib/analytics/summary";
import { streakDays, weekStartKey } from "@/lib/dates";
import { draftToActivityRow, draftToSetRows, setRowsToBlocks } from "@/lib/workout/mapping";
import type { ActivityRow, ActivitySetRow, WorkoutDraft } from "@/lib/workout/types";

const act = (p: Partial<ActivityRow>): ActivityRow => ({
  id: "a", user_id: "u", category: "Strength", title: "t", started_at: "2026-12-01T15:00:00Z", duration_seconds: null, completed: true, metrics: {}, notes: null, ...p,
});
const set = (p: Partial<ActivitySetRow>): ActivitySetRow => ({
  id: "s", user_id: "u", activity_id: "a", exercise: "Bench", position: 0, reps: 5, weight_kg: 100, duration_seconds: null, distance_m: null, metrics: { block_kind: "weighted", set_type: "working" }, notes: null, ...p,
});

describe("summary", () => {
  it("keeps unknown metrics null rather than zero", () => {
    const s = summarize([act({ id: "a" }), act({ id: "b", category: "Sauna", duration_seconds: 900 })], setsByActivity([set({})]), "UTC");
    expect(s.activities).toBe(2);
    expect(s.strengthVolumeKg).toBe(500);
    expect(s.swimM).toBeNull();
    expect(s.minutesByCategory.Strength).toBeNull();
    expect(s.minutesByCategory.Sauna).toBe(15);
  });
  it("computes week start and streaks", () => {
    expect(weekStartKey("2026-12-06")).toBe("2026-11-30"); // Sunday -> Monday
    expect(streakDays(new Set(["2026-12-04", "2026-12-05"]), "2026-12-06")).toBe(2);
    expect(streakDays(new Set(["2026-12-03"]), "2026-12-06")).toBe(0);
  });
});

describe("draft mapping", () => {
  it("round-trips blocks through set rows", () => {
    const d: WorkoutDraft = {
      id: "act1", userId: "u", category: "Strength", title: "Push", mode: "live", startedAt: "2026-12-06T10:00:00Z", status: "finished",
      pausedAt: null, pausedSeconds: 60, endedAt: "2026-12-06T11:00:00Z", manualDurationS: null, metrics: {}, notes: "", plannedWorkoutId: null,
      rest: null, restDefaultS: 90, version: 3, syncedVersion: 0, lastSyncError: null, lastSyncedAt: null, updatedAt: "",
      blocks: [
        { id: "b1", name: "Bench", kind: "weighted", meta: {}, sets: [{ id: "s1", type: "warmup", reps: 10, weightKg: 40 }, { id: "s2", type: "working", reps: 5, weightKg: 100, completedAt: "x" }] },
        { id: "b2", name: "Dip", kind: "bodyweight", meta: {}, supersetGroup: "g", sets: [{ id: "s3", type: "working", reps: 12 }] },
      ],
    };
    const row = draftToActivityRow(d);
    expect(row.duration_seconds).toBe(3540);
    expect(row.completed).toBe(true);
    const rows = draftToSetRows(d);
    expect(rows.map((r) => r.position)).toEqual([0, 1, 2]);
    const blocks = setRowsToBlocks(rows);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].sets[0].type).toBe("warmup");
    expect(blocks[1].supersetGroup).toBe("g");
  });
});
