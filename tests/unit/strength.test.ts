import { describe, expect, it } from "vitest";
import { computeRecords, detectPrs, estimateOneRepMax, setLoadVolume, totalLoadVolume } from "@/lib/analytics/strength";

describe("strength volume", () => {
  it("counts weighted working sets only by default", () => {
    const sets = [
      { kind: "weighted" as const, type: "warmup" as const, reps: 10, weightKg: 40 },
      { kind: "weighted" as const, type: "working" as const, reps: 5, weightKg: 100 },
    ];
    expect(totalLoadVolume(sets)).toBe(500);
    expect(totalLoadVolume(sets, true)).toBe(900);
  });
  it("excludes assisted and timed, and bodyweight without added load", () => {
    expect(setLoadVolume({ kind: "assisted", type: "working", reps: 8, weightKg: 30 })).toBe(0);
    expect(setLoadVolume({ kind: "timed", type: "working", durationS: 60 })).toBe(0);
    expect(setLoadVolume({ kind: "bodyweight", type: "working", reps: 12 })).toBe(0);
    expect(setLoadVolume({ kind: "bodyweight", type: "working", reps: 8, weightKg: 20 })).toBe(160);
  });
});

describe("e1RM and PRs", () => {
  it("uses Epley within 1-12 reps", () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 10)).toBeCloseTo(133.33, 1);
    expect(estimateOneRepMax(100, 15)).toBeNull();
  });
  it("detects PRs against history, ignoring warmups", () => {
    const prior = computeRecords([
      { weightKg: 100, reps: 5, type: "working", date: "2026-01-01" },
      { weightKg: 140, reps: 1, type: "warmup", date: "2026-01-01" },
    ]);
    expect(prior.maxWeightKg).toBe(100);
    expect(detectPrs({ kind: "weighted", type: "working", weightKg: 105, reps: 3 }, prior)).toEqual(["weight"]);
    expect(detectPrs({ kind: "weighted", type: "working", weightKg: 100, reps: 6 }, prior)).toEqual(["e1rm", "reps"]);
    expect(detectPrs({ kind: "weighted", type: "warmup", weightKg: 200, reps: 6 }, prior)).toEqual([]);
    expect(detectPrs({ kind: "weighted", type: "working", weightKg: 50, reps: 5 }, computeRecords([]))).toEqual([]);
  });
});
