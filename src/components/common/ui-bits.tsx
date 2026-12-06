import { cn } from "@/lib/utils";
import { CategoryIcon } from "./category-icon";
import type { AnyCategory } from "@/lib/activities/categories";

export function Stat({ label, value, unit, sub, className }: { label: string; value: React.ReactNode; unit?: string; sub?: string; className?: string }) {
  return (
    <div className={cn("rounded-2xl bg-card p-4", className)}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular tracking-tight">
        {value}
        {unit && <span className="ml-1 text-sm font-medium text-muted-foreground">{unit}</span>}
      </p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function Section({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("mt-6", className)}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-dashed p-5 text-center text-sm text-muted-foreground">{children}</p>;
}

export function CategoryDot({ category, className }: { category: AnyCategory; className?: string }) {
  return (
    <span
      className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-xl", className)}
      style={{ background: `color-mix(in oklch, var(--cat-${category.toLowerCase()}, var(--muted)) 22%, transparent)`, color: `var(--cat-${category.toLowerCase()}, var(--muted-foreground))` }}
    >
      <CategoryIcon category={category} className="size-5" />
    </span>
  );
}

/** "—" for missing data: never show unknown as zero. */
export function fmt(v: number | null | undefined, dp = 0): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("en-US", { maximumFractionDigits: dp, minimumFractionDigits: 0 });
}
