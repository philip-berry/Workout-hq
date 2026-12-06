import { describe, expect, it } from "vitest";
import { golfFromTitle, mapTpOther, parseTpWorkouts } from "@/lib/import/trainingpeaks";
import { metricsByCategory } from "@/lib/validation/schemas";

const CSV = `"Title","WorkoutType","WorkoutDescription","WorkoutDay","DistanceInMeters","TimeTotalInHours","HeartRateAverage"
"Strength","Strength","","2025-01-12","0","0.35","81"
"Golf birkdale 94","Other","","2022-02-18","","4",""
"Golf","Other","","2025-07-04","5377.97","1.811","103"
"Golf","Other","","2025-07-04","7741.81","2.073","99"
"Range","Other","","2022-09-24","","1",""
"Kayaking","Other","","2025-06-28","14734.3","3.896","83"`;

describe("TrainingPeaks 'Other' workouts", () => {
  it("reads course, score, range and walking from titles", () => {
    expect(golfFromTitle("Golf birkdale 94", 4)).toMatchObject({ session_type: "round", course: "Birkdale", score: 94 });
    expect(golfFromTitle("Royal New Kent", 4)).toMatchObject({ course: "Royal New Kent" });
    expect(golfFromTitle("Scc- 4 walk", 4)).toMatchObject({ course: "SCC", transport: "walking", score: undefined });
    expect(golfFromTitle("Golf 1 hour", 1)).toMatchObject({ session_type: "practice", course: undefined });
    expect(golfFromTitle("1 - range", 1)).toMatchObject({ session_type: "range" });
  });

  it("imports only 'Other' rows: golf with stable ids, back-to-back same-day times, kayaking kept out of golf", () => {
    const rows = parseTpWorkouts(CSV).sort((a, b) => a.day.localeCompare(b.day) || a.row - b.row);
    const acts = mapTpOther(rows);
    expect(acts).toHaveLength(5);
    const birk = acts.find((a) => a.title === "Golf · Birkdale")!;
    expect(birk).toMatchObject({ category: "Golf", local_start: "2022-02-18T12:00", duration_seconds: 14400, external_id: "tp-other|2022-02-18|0" });
    const july = acts.filter((a) => a.local_start.startsWith("2025-07-04"));
    expect(july.map((a) => a.local_start)).toEqual(["2025-07-04T12:00", "2025-07-04T13:49"]);
    expect(july[0].metrics).toMatchObject({ distance_walked_m: 5378 });
    expect(acts.find((a) => a.title === "Kayaking")).toMatchObject({ category: "Unclassified" });
    expect(acts.find((a) => a.title === "Driving range")?.metrics).toMatchObject({ session_type: "range" });
    for (const a of acts.filter((x) => x.category === "Golf")) expect(metricsByCategory.Golf.safeParse(a.metrics).success).toBe(true);
  });
});
