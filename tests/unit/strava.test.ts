import { describe, expect, it } from "vitest";
import { findDuplicate, mapStravaActivity, mergeIntoExisting, sportToCategory, type ExistingActivity } from "@/lib/integrations/strava-map";
import { metricsByCategory } from "@/lib/validation/schemas";

const run = { id: 123, name: "Morning Run", sport_type: "Run", start_date: "2026-12-05T13:00:00Z", elapsed_time: 1900, moving_time: 1800, distance: 5012.4, total_elevation_gain: 0, average_heartrate: 151.6, max_heartrate: 170, average_cadence: 82 };

describe("strava mapping", () => {
  it("maps sports to categories", () => {
    expect(sportToCategory({ sport_type: "TrailRun" })).toBe("Running");
    expect(sportToCategory({ sport_type: "VirtualRide" })).toBe("Cycling");
    expect(sportToCategory({ sport_type: "Swim" })).toBe("Swimming");
    expect(sportToCategory({ sport_type: "WeightTraining" })).toBe("Strength");
    expect(sportToCategory({ sport_type: "Yoga" })).toBe("Mobility");
    expect(sportToCategory({ type: "Walk" })).toBe("Unclassified");
  });
  it("maps a run with canonical units, drops zero values, and passes the metrics schema", () => {
    const m = mapStravaActivity(run);
    expect(m.category).toBe("Running");
    expect(m.duration_seconds).toBe(1900);
    expect(m.metrics).toMatchObject({ distance_m: 5012.4, avg_hr: 152, max_hr: 170, avg_cadence_spm: 164, environment: "outdoor", strava: { id: "123", sport_type: "Run" } });
    expect(m.metrics).not.toHaveProperty("elevation_gain_m");
    expect(metricsByCategory.Running.safeParse(m.metrics).success).toBe(true);
  });
  it("maps swims and indoor rides", () => {
    const s = mapStravaActivity({ id: 1, sport_type: "Swim", start_date: run.start_date, distance: 1500, moving_time: 1700 });
    expect(s.metrics).toMatchObject({ total_distance_m: 1500, moving_time_s: 1700 });
    expect(metricsByCategory.Swimming.safeParse(s.metrics).success).toBe(true);
    const r = mapStravaActivity({ id: 2, sport_type: "Ride", trainer: true, start_date: run.start_date, distance: 20000, average_watts: 180 });
    expect(r.metrics).toMatchObject({ environment: "indoor", avg_power_w: 180 });
    expect(metricsByCategory.Cycling.safeParse(r.metrics).success).toBe(true);
  });
  it("leaves unknown duration null", () => {
    expect(mapStravaActivity({ id: 3, sport_type: "Run", start_date: run.start_date }).duration_seconds).toBeNull();
  });
});

describe("strava dedupe", () => {
  const m = mapStravaActivity(run);
  const imp: ExistingActivity = { id: "imp", category: "Running", started_at: "2026-12-05T13:08:00Z", duration_seconds: null, metrics: { activity_group: "g", distance_m: 5000 }, source: "fitbod" };
  it("matches the same category within 15 minutes", () => {
    expect(findDuplicate(m, [imp])?.id).toBe("imp");
    expect(findDuplicate(m, [{ ...imp, started_at: "2026-12-05T13:20:00Z" }])).toBeNull();
    expect(findDuplicate(m, [{ ...imp, category: "Cycling" }])).toBeNull();
    expect(findDuplicate(m, [{ ...imp, metrics: { strava: { id: "999" } } }])).toBeNull();
    expect(findDuplicate(m, [{ ...imp, source: "strava" }])).toBeNull();
  });
  it("fills gaps without overwriting user data", () => {
    const r = mergeIntoExisting(imp, m);
    expect(r.duration_seconds).toBe(1900);
    expect(r.metrics.distance_m).toBe(5000);
    expect(r.metrics.avg_hr).toBe(152);
    expect(r.metrics.activity_group).toBe("g");
    expect((r.metrics.strava as { id: string }).id).toBe("123");
  });
});
