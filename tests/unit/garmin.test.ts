import { describe, expect, it } from "vitest";
import { garminActivityId, mapGarminSession } from "@/lib/import/garmin";
import { metricsByCategory } from "@/lib/validation/schemas";
import { yearsWithLog, type Bucket } from "@/lib/analytics/history";

const base = { total_distance: 0, total_ascent: 0, avg_speed: 0, total_calories: 0, avg_heart_rate: null };

describe("garmin FIT mapping", () => {
  it("reads the activity id from both export file name styles", () => {
    expect(garminActivityId("pberry.2018-02-06-23-24-17-820Z.GarminPush.17678271807.fit.gz")).toBe("17678271807");
    expect(garminActivityId("16887755360.fit.gz")).toBe("16887755360");
  });

  it("maps a strength session with its recorded duration and no invented sets", () => {
    const a = mapGarminSession({ file: "1.fit.gz", device: "fenix3", session: { ...base, start_time: "2017-01-02T16:18:32+00:00", sport: "training", sub_sport: "strength_training", total_elapsed_time: 1877.6, total_timer_time: 1877.6 } });
    expect(a).toMatchObject({ category: "Strength", title: "Strength training", duration_seconds: 1878, swimSet: null, external_id: "1" });
    expect(a.metrics).not.toHaveProperty("avg_hr");
    expect(metricsByCategory.Strength.safeParse(a.metrics).success).toBe(true);
  });

  it("maps a 25 yd pool swim with distance, swim time and one summary set", () => {
    const a = mapGarminSession({ file: "2.fit.gz", session: { ...base, start_time: "2017-01-04T18:05:57+00:00", sport: "swimming", sub_sport: "lap_swimming", total_elapsed_time: 1637.4, total_timer_time: 1042.7, total_distance: 1005.84, pool_length: 22.86, pool_length_unit: "statute" } });
    expect(a.metrics).toMatchObject({ pool_length: 25, pool_unit: "yd", total_distance_m: 1005.8, moving_time_s: 1043 });
    expect(a.swimSet).toEqual({ exercise: "Pool swim", distance_m: 1005.8, duration_seconds: 1043, pool_unit: "yd" });
    expect(metricsByCategory.Swimming.safeParse(a.metrics).success).toBe(true);
  });

  it("maps rides (indoor without distance) and runs; zeros are not stored", () => {
    const ride = mapGarminSession({ file: "3.fit.gz", session: { ...base, start_time: "2017-01-02T16:52:04Z", sport: "cycling", sub_sport: "indoor_cycling", total_elapsed_time: 3270.4 } });
    expect(ride).toMatchObject({ category: "Cycling", title: "Indoor ride", metrics: { environment: "indoor" } });
    expect(ride.metrics).not.toHaveProperty("distance_m");
    const run = mapGarminSession({ file: "4.fit.gz", session: { ...base, start_time: "2019-05-01T11:00:00Z", sport: "running", sub_sport: "generic", total_elapsed_time: 1710, total_distance: 4834, avg_cadence: 84 } });
    expect(run.metrics).toMatchObject({ environment: "outdoor", distance_m: 4834, avg_cadence_spm: 168 });
    expect(metricsByCategory.Cycling.safeParse(ride.metrics).success && metricsByCategory.Running.safeParse(run.metrics).success).toBe(true);
  });

  it("keeps sports the app has no category for as Unclassified, with the distance kept in provenance", () => {
    const a = mapGarminSession({ file: "5.fit.gz", session: { ...base, start_time: "2019-02-02T15:10:37Z", sport: "hiking", sub_sport: "generic", total_elapsed_time: 8879, total_distance: 6994.86 } });
    expect(a).toMatchObject({ category: "Unclassified", title: "Hike", metrics: { garmin: { distance_m: 6994.9 } } });
  });
});

describe("yearly log merge", () => {
  const b = (key: string, sessions: number, hours: number): Bucket => ({ key, sessions, hours, estimatedHours: 0, unknownTime: 0, activeDays: sessions });
  it("adds log-only years, prefers the larger log total, and never invents sessions", () => {
    const out = yearsWithLog([b("2018", 330, 217), b("2022", 211, 300)], [
      { year: 2015, category: "Strength", distance_m: null, duration_seconds: 100 * 3600 },
      { year: 2015, category: "Running", distance_m: 83686, duration_seconds: null },
      { year: 2018, category: "Strength", distance_m: null, duration_seconds: 187 * 3600 },
      { year: 2018, category: "Golf", distance_m: null, duration_seconds: 107 * 3600 },
    ]);
    expect(out.map((y) => y.key)).toEqual(["2015", "2018", "2022"]);
    expect(out[0]).toMatchObject({ hours: 100, from: "log", sessions: null, recordedHours: null });
    expect(out[1]).toMatchObject({ hours: 294, from: "log", sessions: 330, recordedHours: 217 });
    expect(out[2]).toMatchObject({ hours: 300, from: "sessions", loggedHours: null });
  });
});

describe("garmin golf", () => {
  it("maps Garmin golf activities to Golf with distance walked", () => {
    const a = mapGarminSession({ file: "9.fit.gz", session: { start_time: "2021-06-05T13:00:00Z", sport: "golf", sub_sport: "generic", total_elapsed_time: 14400, total_distance: 7200 } });
    expect(a).toMatchObject({ category: "Golf", title: "Golf", duration_seconds: 14400, metrics: { distance_walked_m: 7200 } });
    expect(metricsByCategory.Golf.safeParse(a.metrics).success).toBe(true);
  });
});

describe("garmin visits", () => {
  it("groups activities that follow each other within 30 minutes", async () => {
    const { garminVisits } = await import("@/lib/import/garmin");
    const f = (file: string, start: string, len: number) => ({ file, session: { start_time: start, total_elapsed_time: len } });
    const v = garminVisits([
      f("1.fit", "2017-01-02T16:18:32Z", 1878), // ends 16:49:50
      f("2.fit", "2017-01-02T16:52:04Z", 3270), // same visit
      f("3.fit", "2017-01-02T19:00:00Z", 600), // new visit
    ]);
    expect([v.get("1.fit"), v.get("2.fit"), v.get("3.fit")]).toEqual(["1", "1", "3"]);
  });
});
