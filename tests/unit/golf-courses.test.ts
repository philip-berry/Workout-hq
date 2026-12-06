import { describe, expect, it } from "vitest";
import { courseMatcher, golfSummary, groupCourses, mapsSearchUrl, myMapsId, normalizeCourse, type GolfCourse, type GolfRound } from "@/lib/golf/courses";

const course = (id: string, name: string, region: string | null = "Virginia", aliases: string[] = [], country = "United States of America"): GolfCourse => ({ id, name, region, country, aliases });
const round = (p: Partial<GolfRound>): GolfRound => ({ id: "r", day: "2025-01-01", course: null, score: null, holes: null, par: null, sessionType: "round", seconds: 14400, ...p });

describe("course names", () => {
  it("normalizes away generic words and punctuation", () => {
    expect(normalizeCourse("The Golf Club at the Highlands")).toBe(normalizeCourse("The Highlands"));
    expect(normalizeCourse("Nashville Golf & Athletic Club")).toBe(normalizeCourse("Nashville Athletic Golf Club"));
    expect(normalizeCourse("Bobby Jones Golf Club (Ross)")).toBe(normalizeCourse("Bobby Jones Golf Course - Ross"));
    expect(normalizeCourse("Widow's Walk Golf Course")).toBe("widows walk");
  });
  it("matches by alias", () => {
    const m = courseMatcher([course("s", "Sycamore Creek", "Virginia", ["Sycamore"])]);
    expect(m("Sycamore Creek Golf Course")?.id).toBe("s");
    expect(m("Sycamore")?.id).toBe("s");
    expect(m("Willow Oaks")).toBeNull();
  });
});

describe("golfSummary", () => {
  it("counts days per course, best 18-hole score, unlisted courses and yearly rounds", () => {
    const courses = [course("s", "Scituate Country Club", "Massachusetts"), course("k", "Kinloch Golf Club")];
    const rounds = [
      round({ id: "1", day: "2025-07-04", course: "Scituate Country Club", score: 50, holes: 9 }),
      round({ id: "2", day: "2025-07-04", course: "Scituate Country Club", score: 46, holes: 9 }),
      round({ id: "3", day: "2025-07-05", course: "Scituate Country Club", score: 95, holes: 18 }),
      round({ id: "4", day: "2024-11-26", course: "Kinloch Golf Club", score: 94, holes: 18 }),
      round({ id: "5", day: "2026-04-04", course: "Hanover Country Club", score: 95, holes: 18 }),
      round({ id: "6", day: "2026-03-26", sessionType: "range" }),
    ];
    const s = golfSummary(courses, rounds);
    const sc = s.courses.find((c) => c.course.id === "s")!;
    expect(sc).toMatchObject({ played: 2, best18: 95, last: "2025-07-05" });
    expect(s.unlisted).toEqual([{ name: "Hanover Country Club", played: 1, last: "2026-04-04" }]);
    expect(s.rounds).toBe(4); // days with a round; the range session is not a round
    expect(s.best18?.score).toBe(94);
    expect(s.avg18Recent).toBe(Math.round(((95 + 94 + 95) / 3) * 10) / 10);
    expect(s.roundsByYear).toEqual([{ year: "2024", rounds: 1 }, { year: "2025", rounds: 2 }, { year: "2026", rounds: 1 }]);
  });
  it("groups courses by country and region", () => {
    const g = groupCourses([course("a", "B", "Virginia"), course("b", "A", "Virginia"), course("c", "C", null, [], "Barbados")].map((c) => ({ course: c })));
    expect(g.map((x) => x.country)).toEqual(["Barbados", "United States of America"]);
    expect(g[1].regions[0].rows.map((r) => r.course.name)).toEqual(["A", "B"]);
  });
});

describe("map links", () => {
  it("reads a My Maps id from the edit link and rejects other hosts", () => {
    expect(myMapsId("https://www.google.com/maps/d/u/0/edit?mid=1vSFnn3zRvwEqwv55iAwqgQZpr40&ll=38.6%2C-76.3&z=6")).toBe("1vSFnn3zRvwEqwv55iAwqgQZpr40");
    expect(myMapsId("https://evil.example/maps/d/edit?mid=1vSFnn3zRvwEqwv55iAwqgQZpr40")).toBeNull();
    expect(myMapsId("not a map")).toBeNull();
    expect(myMapsId('<iframe src="https://www.google.com/maps/d/embed?mid=1vSFnn3zRvwEqwv55iAwqgQZpr40&ehbc=2E312F" width="640" height="480"></iframe>')).toBe("1vSFnn3zRvwEqwv55iAwqgQZpr40");
    expect(myMapsId('<iframe src="https://evil.example/maps/d/embed?mid=1vSFnn3zRvwEqwv55iAwqgQZpr40"></iframe>')).toBeNull();
  });
  it("builds a search link", () => {
    expect(mapsSearchUrl({ name: "Kinloch Golf Club", region: "Virginia", country: "United States of America" })).toContain("Kinloch%20Golf%20Club%2C%20Virginia");
  });
});
