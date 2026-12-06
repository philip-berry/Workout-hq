"use client";
import { MUSCLE_LABEL, type Muscle } from "@/lib/analytics/muscles";
import { cn } from "@/lib/utils";

/**
 * Original, schematic front/back figure. Each region is a simple shape drawn
 * for the figure's left side and mirrored, so geometry stays symmetric.
 * Fill is a single-hue sequential scale: neutral body tone -> full hue.
 */
type Shape = { muscle: Muscle; d: string; mirror?: boolean };

const HEAD = "M100 10 C112 10 118 20 118 32 C118 45 110 52 100 52 C90 52 82 45 82 32 C82 20 88 10 100 10 Z";
const NECK = "M92 50 L108 50 L110 62 L90 62 Z";
const JOINTS_L = [
  "M45 210 Q52 206 59 210 L60 226 Q53 232 46 226 Z", // hand
  "M76 296 Q85 292 94 296 L93 308 Q85 312 77 308 Z", // knee
  "M76 372 L92 372 Q96 384 92 390 L74 390 Q72 382 76 372 Z", // foot
];

const FRONT: Shape[] = [
  { muscle: "traps", d: "M90 60 Q80 66 70 70 L90 70 Z", mirror: true },
  { muscle: "shoulders", d: "M68 70 Q54 71 50 86 Q48 98 53 106 Q60 93 74 88 L76 74 Z", mirror: true },
  { muscle: "chest", d: "M78 74 L98 72 L98 110 Q86 116 76 108 Q72 92 78 74 Z", mirror: true },
  { muscle: "biceps", d: "M53 110 Q61 100 68 106 L65 148 Q57 153 50 147 Q47 128 53 110 Z", mirror: true },
  { muscle: "forearms", d: "M49 152 Q57 157 64 152 L59 205 Q52 208 46 204 Q42 178 49 152 Z", mirror: true },
  { muscle: "abs", d: "M88 116 L98 115 L98 136 L88 137 Z M88 140 L98 139 L98 160 L88 160 Z M88 163 L98 163 L98 186 Q92 188 88 184 Z", mirror: true },
  { muscle: "obliques", d: "M76 112 Q82 117 85 118 L85 184 Q78 182 74 174 Q70 142 76 112 Z", mirror: true },
  { muscle: "abductors", d: "M72 180 Q76 186 79 194 L72 230 Q64 214 67 196 Z", mirror: true },
  { muscle: "quads", d: "M81 194 Q90 198 94 204 Q89 232 95 256 L93 290 Q84 297 76 290 Q68 260 73 232 Z", mirror: true },
  { muscle: "adductors", d: "M96 204 L99 204 L99 252 Q93 244 92 230 Z", mirror: true },
  { muscle: "calves", d: "M77 314 Q85 310 92 314 Q94 342 89 368 L80 368 Q73 342 77 314 Z", mirror: true },
];

const BACK: Shape[] = [
  { muscle: "traps", d: "M100 54 L112 62 L128 70 L110 84 L100 126 L90 84 L72 70 L88 62 Z" },
  { muscle: "shoulders", d: "M68 70 Q54 71 50 86 Q48 98 53 106 Q60 93 74 88 L76 74 Z", mirror: true },
  { muscle: "upper_back", d: "M76 78 L88 86 L97 124 L80 118 Q74 98 76 78 Z", mirror: true },
  { muscle: "lats", d: "M74 102 Q80 120 97 128 L88 168 Q80 162 76 150 Q70 126 74 102 Z", mirror: true },
  { muscle: "triceps", d: "M53 110 Q61 100 68 106 L65 148 Q57 153 50 147 Q47 128 53 110 Z", mirror: true },
  { muscle: "forearms", d: "M49 152 Q57 157 64 152 L59 205 Q52 208 46 204 Q42 178 49 152 Z", mirror: true },
  { muscle: "lower_back", d: "M91 168 L100 132 L109 168 L110 194 Q100 198 90 194 Z" },
  { muscle: "obliques", d: "M76 154 Q81 164 87 170 L88 192 Q78 190 73 180 Z", mirror: true },
  { muscle: "abductors", d: "M71 184 L74 196 Q70 214 73 230 L69 226 Q63 208 71 184 Z", mirror: true },
  { muscle: "glutes", d: "M76 196 Q87 192 99 198 L99 234 Q86 240 76 232 Q71 214 76 196 Z", mirror: true },
  { muscle: "hamstrings", d: "M76 238 Q87 244 98 240 L95 290 Q85 296 78 290 Q70 264 76 238 Z", mirror: true },
  { muscle: "calves", d: "M77 312 Q86 306 93 313 Q95 340 89 368 L80 368 Q72 340 77 312 Z", mirror: true },
];

const MIRROR = "translate(200 0) scale(-1 1)";

/** Values at or below `floor` render as the neutral body (e.g. >=90% recovered = fresh). */
export function loadFill(v: number, hue = "var(--load)", floor = 0.1): string {
  if (!(v > floor)) return "var(--body)";
  const pct = Math.round(30 + ((Math.min(1, v) - floor) / (1 - floor)) * 70);
  return `color-mix(in oklch, ${hue} ${pct}%, var(--body))`;
}

export function BodyFigure({
  side, values, hue, selected, onSelect, className, label, floor,
}: {
  floor?: number;
  side: "front" | "back";
  values: Partial<Record<Muscle, number>>;
  hue?: string;
  selected?: Muscle | null;
  onSelect?: (m: Muscle) => void;
  className?: string;
  label?: string;
}) {
  const shapes = side === "front" ? FRONT : BACK;
  const interactive = !!onSelect;
  return (
    <svg viewBox="40 4 120 392" className={cn("h-auto w-full", className)} role="group" aria-label={label ?? `${side} view`}>
      <g fill="var(--body-joint)" stroke="var(--card)" strokeWidth={2} strokeLinejoin="round">
        <path d={HEAD} />
        <path d={NECK} />
        {JOINTS_L.map((d) => (
          <g key={d}><path d={d} /><path d={d} transform={MIRROR} /></g>
        ))}
      </g>
      {shapes.map(({ muscle, d, mirror }) => {
        const v = values[muscle] ?? 0;
        const isSel = selected === muscle;
        const common = {
          d,
          fill: loadFill(v, hue, floor),
          stroke: isSel ? "var(--foreground)" : "var(--card)",
          strokeWidth: isSel ? 2.5 : 2,
          strokeLinejoin: "round" as const,
        };
        return (
          <g
            key={`${side}-${muscle}`}
            data-muscle={muscle}
            className={cn(interactive && "cursor-pointer outline-none focus-visible:opacity-80")}
            role={interactive ? "button" : undefined}
            tabIndex={interactive ? 0 : undefined}
            aria-label={interactive ? MUSCLE_LABEL[muscle] : undefined}
            aria-pressed={interactive ? isSel : undefined}
            onClick={interactive ? () => onSelect!(muscle) : undefined}
            onKeyDown={interactive ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect!(muscle); } } : undefined}
          >
            <title>{MUSCLE_LABEL[muscle]}</title>
            <path {...common} />
            {mirror && <path {...common} transform={MIRROR} />}
          </g>
        );
      })}
    </svg>
  );
}

/** Legend for the sequential scale: identity never relies on colour alone (values listed too). */
export function LoadLegend({ low, high, hue, floor = 0.1 }: { low: string; high: string; hue?: string; floor?: number }) {
  const stops = [0, 0.3, 0.55, 0.8, 1];
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span>{low}</span>
      <span className="flex h-2.5 flex-1 overflow-hidden rounded-full">
        {stops.map((s) => <span key={s} className="flex-1" style={{ background: loadFill(s, hue, floor) }} />)}
      </span>
      <span>{high}</span>
    </div>
  );
}
