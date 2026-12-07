import { describe, expect, it } from "vitest";
import { activitySeconds, historyRollup, monthsOfYear, MAX_ESTIMATE_S, SECONDS_PER_SET, yearlyLogRows, type SetTiming } from "@/lib/analytics/history";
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

describe("yearlyLogRows", () => {
  const tz = "America/New_York";
  it("uses yearly totals where present and adds up recorded sessions elsewhere", () => {
    const acts = [
      act({ id: "r", category: "Running", started_at: "2021-03-01T15:00:00Z", duration_seconds: 1800, metrics: { distance_m: 5000 } }),
      act({ id: "w", category: "Swimming", started_at: "2021-03-02T15:00:00Z", duration_seconds: 2400, metrics: { total_distance_m: 1500 } }),
      act({ id: "s", category: "Strength", started_at: "2021-03-03T15:00:00Z", duration_seconds: null }),
      act({ id: "m", category: "Mobility", started_at: "2021-03-03T16:00:00Z", duration_seconds: 900 }),
      act({ id: "sa", category: "Sauna", started_at: "2021-03-03T17:00:00Z", duration_seconds: 1200 }),
      act({ id: "st", category: "Steam", started_at: "2021-03-04T17:00:00Z", duration_seconds: 600 }),
      act({ id: "u", category: "Unclassified", started_at: "2021-03-05T17:00:00Z", duration_seconds: 300 }),
      act({ id: "old", category: "Running", started_at: "2019-05-01T15:00:00Z", duration_seconds: 3600, metrics: { distance_m: 10000 } }),
    ];
    const sets = new Map<string, SetTiming[]>([["s", [{ activity_id: "s", duration_seconds: null }, { activity_id: "s", duration_seconds: null }]]]);
    const rows = yearlyLogRows(acts, sets, tz, [{ year: 2019, category: "Running", distance_m: 2_000_000, duration_seconds: 360_000 }]);
    expect(rows.map((r) => [r.year, r.from])).toEqual([[2021, "sessions"], [2019, "log"]]);
    const y21 = rows[0];
    expect(y21.run).toEqual({ distance_m: 5000, seconds: 1800 });
    expect(y21.swim).toEqual({ distance_m: 1500, seconds: 2400 });
    // 2 sets × 120 s + mobility + sauna + steam + other cardio
    expect(y21.strength.seconds).toBe(2 * SECONDS_PER_SET + 900 + 1200 + 600 + 300);
    expect(y21.bike).toEqual({ distance_m: null, seconds: null });
    expect(y21.golf.seconds).toBeNull();
    // The log year ignores its recorded sessions.
    expect(rows[1].run).toEqual({ distance_m: 2_000_000, seconds: 360_000 });
  });
});

describe("yearlyLogRows set distances", () => {
  it("falls back to set distances (reps × per-rep distance) when the activity has none", () => {
    const acts = [
      act({ id: "sw", category: "Swimming", started_at: "2026-06-10T15:00:00Z", duration_seconds: null }),
      act({ id: "rn", category: "Running", started_at: "2026-06-11T15:00:00Z", duration_seconds: null }),
    ];
    const sets = new Map<string, SetTiming[]>([
      ["sw", [{ activity_id: "sw", duration_seconds: 1005, distance_m: 25, reps: 36 }]],
      ["rn", [{ activity_id: "rn", duration_seconds: 1800, distance_m: 5000, reps: null }, { activity_id: "rn", duration_seconds: 600, distance_m: null, reps: null }]],
    ]);
    const [y] = yearlyLogRows(acts, sets, "America/New_York", []);
    expect(y.swim).toEqual({ distance_m: 900, seconds: 1005 });
    expect(y.run).toEqual({ distance_m: 5000, seconds: 2400 });
  });
});
