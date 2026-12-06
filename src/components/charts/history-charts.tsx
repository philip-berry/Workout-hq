"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { addDays, weekStartKey } from "@/lib/dates";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--popover-foreground)", fontSize: 12 },
  labelStyle: { color: "var(--muted-foreground)" },
  cursor: { fill: "color-mix(in oklch, var(--foreground) 6%, transparent)" },
};

/** `outlined`: the value comes from a summary (yearly log) rather than session records. */
export interface BarDatum { key: string; label: string; value: number; sub?: string; outlined?: boolean }

const nf = (v: number, dp = 0) => v.toLocaleString("en-US", { maximumFractionDigits: dp });

/**
 * Single-measure bars with a highlighted bar (e.g. the current year) and value labels
 * on top. Used for few bars (years / months) where every label fits.
 */
export function ValueBars({
  data, unit, color = "var(--primary)", highlight, dp = 0, showLabels = true, onPick, height = 180,
}: {
  data: BarDatum[];
  unit?: string;
  color?: string;
  highlight?: string;
  dp?: number;
  showLabels?: boolean;
  onPick?: (key: string) => void;
  height?: number;
}) {
  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 18, right: 4, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" {...axis} interval={0} />
          <YAxis {...axis} width={44} allowDecimals={false} />
          <Tooltip
            {...tooltipStyle}
            labelFormatter={(_, p) => (p?.[0]?.payload as BarDatum | undefined)?.key ?? ""}
            formatter={(v, _n, p) => [`${nf(Number(v), dp)}${unit ? ` ${unit}` : ""}${(p.payload as BarDatum).sub ? ` · ${(p.payload as BarDatum).sub}` : ""}`, ""]}
            separator=""
          />
          <Bar dataKey="value" isAnimationActive={false} radius={[4, 4, 0, 0]} maxBarSize={36} onClick={onPick ? (d) => onPick((d as unknown as BarDatum).key) : undefined} cursor={onPick ? "pointer" : undefined}>
            {data.map((d) => (
              <Cell
                key={d.key}
                fill={d.outlined ? `color-mix(in oklch, ${color} 22%, transparent)` : !highlight || d.key === highlight ? color : `color-mix(in oklch, ${color} 45%, var(--muted))`}
                stroke={d.outlined ? color : undefined}
                strokeWidth={d.outlined ? 1.5 : 0}
                strokeDasharray={d.outlined ? "3 2" : undefined}
              />
            ))}
            {showLabels && <LabelList dataKey="value" position="top" fontSize={10} fill="var(--muted-foreground)" formatter={(v: unknown) => (Number(v) ? nf(Number(v), dp) : "")} />}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * GitHub-style calendar heatmap for the last `weeks` weeks ending today.
 * Sequential single hue; empty days use the surface tone. Tap a day for its value.
 */
export function CalendarHeatmap({
  days, today, weeks = 53, metric, color = "var(--primary)",
}: {
  days: Map<string, { sessions: number; hours: number }>;
  today: string;
  weeks?: number;
  metric: "sessions" | "hours";
  color?: string;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const { cols, max, monthLabels } = useMemo(() => {
    const start = addDays(weekStartKey(today), -(weeks - 1) * 7);
    const cols: string[][] = [];
    let max = 0;
    const monthLabels: Array<{ col: number; label: string }> = [];
    for (let w = 0; w < weeks; w++) {
      const col: string[] = [];
      for (let d = 0; d < 7; d++) {
        const k = addDays(start, w * 7 + d);
        col.push(k);
        const v = days.get(k);
        if (v && k <= today) max = Math.max(max, metric === "sessions" ? v.sessions : v.hours);
      }
      const firstOfMonth = col.find((k) => k.endsWith("-01"));
      if (firstOfMonth || w === 0) monthLabels.push({ col: w, label: MONTHS[Number((firstOfMonth ?? col[0]).slice(5, 7)) - 1] });
      cols.push(col);
    }
    return { cols, max, monthLabels };
  }, [days, today, weeks, metric]);

  const cell = 11, gap = 2, top = 14, left = 0;
  const width = left + weeks * (cell + gap);
  const height = top + 7 * (cell + gap);
  const shade = (v: number) => {
    if (!(v > 0)) return "var(--secondary)";
    const t = max > 0 ? Math.min(1, v / max) : 1;
    return `color-mix(in oklch, ${color} ${Math.round(25 + t * 75)}%, var(--secondary))`;
  };
  const p = picked ? days.get(picked) : null;
  return (
    <div>
      <div className="overflow-x-auto pb-1" ref={(el) => { if (el) el.scrollLeft = el.scrollWidth; }}>
        <svg width={width} height={height} role="img" aria-label={`Activity calendar, last ${weeks} weeks`}>
          {monthLabels.map((m) => (
            <text key={`${m.col}-${m.label}`} x={left + m.col * (cell + gap)} y={10} fontSize={9} fill="var(--muted-foreground)">{m.label}</text>
          ))}
          {cols.map((col, w) =>
            col.map((k, d) => {
              if (k > today) return null;
              const v = days.get(k);
              const val = v ? (metric === "sessions" ? v.sessions : v.hours) : 0;
              return (
                <rect
                  key={k}
                  x={left + w * (cell + gap)}
                  y={top + d * (cell + gap)}
                  width={cell}
                  height={cell}
                  rx={2.5}
                  fill={shade(val)}
                  stroke={picked === k ? "var(--foreground)" : "none"}
                  onClick={() => setPicked(k === picked ? null : k)}
                >
                  <title>{`${k}: ${v ? `${v.sessions} session${v.sessions === 1 ? "" : "s"}${v.hours ? `, ${nf(v.hours, 1)} h` : ""}` : "rest day"}`}</title>
                </rect>
              );
            }),
          )}
        </svg>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span aria-live="polite">
          {picked ? `${picked}: ${p ? `${p.sessions} session${p.sessions === 1 ? "" : "s"}${p.hours ? ` · ${nf(p.hours, 1)} h` : ""}` : "rest day"}` : "Tap a day"}
        </span>
        <span className="flex items-center gap-1">
          Less
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <span key={t} className="inline-block size-2.5 rounded-[3px]" style={{ background: t === 0 ? "var(--secondary)" : `color-mix(in oklch, ${color} ${Math.round(25 + t * 75)}%, var(--secondary))` }} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
