"use client";
import { cn } from "@/lib/utils";

export function RatingPicker({ value, onChange, label, hint }: { value: number | null | undefined; onChange: (v: number | null) => void; label: string; hint?: string }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className={cn(
              "h-11 rounded-xl text-base font-semibold transition-colors",
              value === n ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
            )}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
