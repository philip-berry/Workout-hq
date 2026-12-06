import { describe, expect, it } from "vitest";
import { cToDisplay, displayToKg, displayToMeters, formatDuration, kgToDisplay, metersToSwim, parseDuration, swimToMeters } from "@/lib/units";

describe("units", () => {
  it("round-trips weight", () => {
    expect(kgToDisplay(displayToKg(225, "lb"), "lb")).toBe(225);
    expect(kgToDisplay(100, "lb")).toBe(220.5);
    expect(displayToKg(100, "kg")).toBe(100);
  });
  it("converts distances", () => {
    expect(displayToMeters(1, "mi")).toBeCloseTo(1609.344);
    expect(metersToSwim(swimToMeters(100, "yd"), "yd")).toBe(100);
    expect(swimToMeters(100, "yd")).toBeCloseTo(91.44);
  });
  it("converts temperature", () => {
    expect(cToDisplay(80, "F")).toBe(176);
  });
  it("formats and parses durations", () => {
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("—");
    expect(parseDuration("1:30")).toBe(90);
    expect(parseDuration("1:02:05")).toBe(3725);
    expect(parseDuration("45")).toBe(45);
    expect(parseDuration("abc")).toBeNull();
  });
});
