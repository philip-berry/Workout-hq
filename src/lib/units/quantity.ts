import type { Quantity } from "@/lib/activities/fields";
import { cToDisplay, displayToC, displayToMeters, metersToDisplay, metersToSwim, swimToMeters, type UnitPrefs } from "./index";

export function quantityUnit(q: Quantity | undefined, u: UnitPrefs): string {
  switch (q) {
    case "distance": return u.distance;
    case "speed": return u.distance === "mi" ? "mph" : "km/h";
    case "elevation": return u.distance === "mi" ? "ft" : "m";
    case "temperature": return `°${u.temperature}`;
    case "swimDistance": return u.swim;
    default: return "";
  }
}

export function toDisplay(q: Quantity | undefined, v: number, u: UnitPrefs): number {
  switch (q) {
    case "distance": return metersToDisplay(v, u.distance);
    case "speed": return Math.round((u.distance === "mi" ? v * 2.2369363 : v * 3.6) * 10) / 10;
    case "elevation": return Math.round(u.distance === "mi" ? v * 3.2808399 : v);
    case "temperature": return cToDisplay(v, u.temperature);
    case "swimDistance": return metersToSwim(v, u.swim);
    default: return v;
  }
}

export function fromDisplay(q: Quantity | undefined, v: number, u: UnitPrefs): number {
  switch (q) {
    case "distance": return displayToMeters(v, u.distance);
    case "speed": return u.distance === "mi" ? v / 2.2369363 : v / 3.6;
    case "elevation": return u.distance === "mi" ? v / 3.2808399 : v;
    case "temperature": return displayToC(v, u.temperature);
    case "swimDistance": return swimToMeters(v, u.swim);
    default: return v;
  }
}
