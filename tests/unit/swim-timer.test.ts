import { describe, expect, it } from "vitest";
import { pacePer100, swimTotals } from "@/lib/analytics/swim";
import { elapsedSeconds, restRemaining } from "@/lib/workout/timer";

describe("swim", () => {
  it("totals distance and pace from timed reps only", () => {
    const yd100 = 91.44;
    const t = swimTotals([
      { distanceM: yd100, durationS: 80, completedAt: "x" },
      { distanceM: yd100, durationS: 84, completedAt: "x" },
      { distanceM: yd100, durationS: null, completedAt: null },
    ]);
    expect(t.distanceM).toBeCloseTo(274.32);
    expect(pacePer100(t.timedS, t.timedDistanceM, "yd")).toBeCloseTo(82);
    expect(swimTotals([{ distanceM: 50, completedAt: null }], { completedOnly: true }).distanceM).toBe(0);
  });
});

describe("timers", () => {
  it("derives elapsed time from timestamps and pauses", () => {
    const start = "2026-12-06T10:00:00.000Z";
    const now = Date.parse("2026-12-06T10:10:00.000Z");
    expect(elapsedSeconds(start, { now })).toBe(600);
    expect(elapsedSeconds(start, { now, pausedSeconds: 60 })).toBe(540);
    expect(elapsedSeconds(start, { now, pausedAt: "2026-12-06T10:05:00.000Z" })).toBe(300);
    expect(restRemaining({ startedAt: start, durationS: 90 }, Date.parse(start) + 30000)).toBe(60);
  });
});
