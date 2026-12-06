"use client";
import type { ActivityCategory } from "@/lib/activities/categories";
import { METRIC_FIELDS } from "@/lib/activities/fields";
import type { UnitPrefs } from "@/lib/units";
import { fromDisplay, quantityUnit, toDisplay } from "@/lib/units/quantity";
import { cn } from "@/lib/utils";
import { NumInput } from "./num-input";
import { RatingPicker } from "./rating";

export function MetricsForm({
  category,
  metrics,
  units,
  onChange,
  exclude = [],
}: {
  category: ActivityCategory;
  metrics: Record<string, unknown>;
  units: UnitPrefs;
  onChange: (key: string, value: unknown) => void;
  exclude?: string[];
}) {
  const fields = METRIC_FIELDS[category].filter((f) => !exclude.includes(f.key));
  if (!fields.length) return null;
  return (
    <div className="grid grid-cols-2 gap-3">
      {fields.map((f) => {
        const v = metrics[f.key];
        if (f.type === "rating")
          return (
            <div key={f.key} className="col-span-2">
              <RatingPicker label={f.label} hint={f.hint} value={typeof v === "number" ? v : null} onChange={(n) => onChange(f.key, n ?? undefined)} />
            </div>
          );
        if (f.type === "select")
          return (
            <div key={f.key} className="col-span-2">
              <span className="mb-1 block text-sm font-medium">{f.label}</span>
              <div className="flex flex-wrap gap-1.5">
                {f.options.map((o) => (
                  <button
                    type="button"
                    key={String(o.value)}
                    onClick={() => onChange(f.key, v === o.value ? undefined : o.value)}
                    className={cn("h-10 rounded-full px-4 text-sm font-medium", v === o.value ? "bg-primary text-primary-foreground" : "bg-secondary")}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          );
        if (f.type === "text")
          return (
            <label key={f.key} className="col-span-2 block">
              <span className="mb-1 block text-sm font-medium">{f.label}</span>
              <input
                className="h-11 w-full rounded-xl border border-input bg-transparent px-3 outline-none focus:border-ring"
                value={typeof v === "string" ? v : ""}
                onChange={(e) => onChange(f.key, e.target.value || undefined)}
              />
            </label>
          );
        const unit = f.quantity ? quantityUnit(f.quantity, units) : (f.unitLabel ?? "");
        const display = typeof v === "number" ? toDisplay(f.quantity, v, units) : null;
        return (
          <label key={f.key} className="block">
            <span className="mb-1 block text-sm font-medium">
              {f.label} {unit && <span className="text-muted-foreground">({unit})</span>}
            </span>
            <NumInput
              ariaLabel={f.label}
              integer={f.integer}
              value={display}
              onChange={(n) => onChange(f.key, n == null ? undefined : fromDisplay(f.quantity, n, units))}
            />
          </label>
        );
      })}
    </div>
  );
}
