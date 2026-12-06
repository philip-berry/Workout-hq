import { describe, expect, it } from "vitest";
import { activitySeconds, historyRollup, monthsOfYear, MAX_ESTIMATE_S, SECONDS_PER_SET, type SetTiming } from "@/lib/analytics/history";
import type { ActivityRow } from "@/lib/workout/types";

const act = (p: Partial<ActivityRow>): ActivityRow => ({
  id: "a", user_id: "u", category: "Strength", title: "t", started_at: "2026-03-10T15:00:00Z", duration_seconds: null, completed: true, metrics: {}, notes: null, ...p,
});
const t = (activity_id: string, duration_seconds: number | null = null): SetTiming => ({ activity_id, duration_seconds });

describe("activitySeconds", () => {
  it("prefers recorded duration", () => {
    expect(activitySeconds(act({ duration_seconds: 1800 }), [t("a")])).toEqual({ seconds: 1800, estimated: false });
  });
  it("estimates from sets when no duration", () => {
    expect(activitySeconds(act({}), [t("a"), t("a", 600)])).toEqual({ seconds: SECONDS_PER_SET + 600, estimated: true });
  });
  it("caps estimates and returns null when unknown", () => {
    expect(activitySeconds(act({}), Array.from({ length: 200 }, () => t("a")))!.seconds).toBe(MAX_ESTIMATE_S);
    expect(activitySeconds(act({}), [])).toBeNull();
  });
});

describe("historyRollup", () => {
  it("counts visits once across grouped activities, by year and month", () => {
    const acts = [
      act({ id: "a", metrics: { activity_group: "v1" }, duration_seconds: 3600 }),
      act({ id: "b", category: "Mobility", metrics: { activity_group: "v1" }, duration_seconds: 900 }),
      act({ id: "c", started_at: "2025-07-01T15:00:00Z" }),
      act({ id: "d", started_at: "2026-05-02T15:00:00Z", completed: false, duration_seconds: 999 }),
    ];
    const r = historyRollup(acts, new Map([["c", [t("c"), t("c")]]]), "UTC");
    expect(r.years.map((y) => [y.key, y.sessions])).toEqual([["2025", 1], ["2026", 1]]);
    expect(r.years[1].hours).toBeCloseTo(1.25);
    expect(r.years[0].estimatedHours).toBeCloseTo((2 * SECONDS_PER_SET) / 3600);
    const months = monthsOfYear(r, "2026");
    expect(months).toHaveLength(12);
    expect(months[2].sessions).toBe(1);
    expect(months[4].sessions).toBe(0);
    expect(r.categories.get("2026")!.get("Mobility")!.sessions).toBe(1);
    expect(r.firstDay).toBe("2025-07-01");
  });
  it("tracks activities with no time info separately", () => {
    const r = historyRollup([act({})], new Map(), "UTC");
    expect(r.years[0].hours).toBe(0);
    expect(r.years[0].unknownTime).toBe(1);
  });
});
