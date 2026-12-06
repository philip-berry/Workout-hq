import { describe, expect, it } from "vitest";
import { dedupeSessions, parseLocalStart, parseSaunaLog, saunaMetrics } from "@/lib/import/sauna";
import { metricsByCategory } from "@/lib/validation/schemas";

const APP = `DURATIONUNIT;TEMPERATUREUNIT;START;SAUNATYPE;DURATION;TEMPERATURE;HUMIDITY;HEARTRATE;COLDSHOWER;INFUSION;NOTES;ID
min;°F;1/3/23, 2:16 PM;Sauna;5;176;65;--;true;false;;AAA-1
min;°F;5/7/24, 6:24 AM;Steam Bath;10;176;65;--;false;false;felt great;BBB-2
min;°F;10/11/26, 9:31 AM;Steam Bath;10;177;65;--;true;false;;CCC-3
Version: 1.6`;
const CSV = `Sauna Type,Temperature (F),Duration (min),Humidity (%),Start Time,Cold Shower / Plunge,Heart Rate,Notes
Steam Bath,177,10,65,"10/11/26, 9:31 AM",Yes,,
Traditional,180,20,15,"10/12/26, 9:31 AM",Yes,,`;

describe("sauna logs", () => {
  it("parses local start times", () => {
    expect(parseLocalStart("1/3/23, 2:16 PM")).toBe("2023-01-03T14:16");
    expect(parseLocalStart("12/1/25, 12:05 AM")).toBe("2025-12-01T00:05");
    expect(parseLocalStart("nope")).toBeNull();
  });

  it("reads the app export: types, °F→°C, minutes, cold shower, unknown heart rate", () => {
    const { sessions, rejected } = parseSaunaLog(APP);
    expect(rejected).toEqual([]);
    expect(sessions).toHaveLength(3);
    expect(sessions[0]).toMatchObject({ source: "sauna_app", external_id: "AAA-1", category: "Sauna", local_start: "2023-01-03T14:16", duration_seconds: 300, temperature_c: 80, humidity_pct: 65, avg_hr: null, cold_after: true, notes: "Cold shower / plunge after" });
    // 176 °F is outside a steam room's range (≤ 70 °C): kept in raw, not as a measured temperature.
    expect(sessions[1]).toMatchObject({ category: "Steam", temperature_c: null, notes: "felt great", cold_after: false });
    expect(metricsByCategory.Sauna.safeParse(saunaMetrics(sessions[0])).success).toBe(true);
    expect(metricsByCategory.Steam.safeParse(saunaMetrics(sessions[1])).success).toBe(true);
  });

  it("reads the CSV log and drops the session both logs contain", () => {
    const csv = parseSaunaLog(CSV).sessions;
    expect(csv[1]).toMatchObject({ source: "sauna_csv", category: "Sauna", temperature_c: 82.2, humidity_pct: 15, duration_seconds: 1200, external_id: "Sauna|2026-10-12T09:31" });
    const { kept, duplicates } = dedupeSessions([...parseSaunaLog(APP).sessions, ...csv]);
    expect(kept).toHaveLength(4);
    expect(duplicates.map((d) => d.local_start)).toEqual(["2026-10-11T09:31"]);
  });
});
