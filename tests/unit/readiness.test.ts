import { describe, expect, it } from "vitest";
import { readinessEstimate } from "@/lib/analytics/readiness";

describe("readiness", () => {
  it("scales 0-100 with inverted stiffness inputs", () => {
    expect(readinessEstimate({ energy: 5, soreness: 1, hips: 1, back: 1, shoulders: 1 }).score).toBe(100);
    expect(readinessEstimate({ energy: 1, soreness: 5, hips: 5, back: 5, shoulders: 5 }).score).toBe(0);
    expect(readinessEstimate({ energy: 3, soreness: 3, hips: 3, back: 3, shoulders: 3 }).score).toBe(50);
    expect(readinessEstimate({ energy: 3, soreness: 3, hips: 3, back: 3, shoulders: 3, sleep_quality: 5 }).parts).toHaveLength(6);
  });
});
