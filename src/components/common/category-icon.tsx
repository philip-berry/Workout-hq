import { Bike, CircleHelp, Cloud, Dumbbell, Flag, Flame, Footprints, StretchHorizontal, Waves } from "lucide-react";
import type { AnyCategory } from "@/lib/activities/categories";

const ICONS = {
  Strength: Dumbbell,
  Swimming: Waves,
  Cycling: Bike,
  Running: Footprints,
  Mobility: StretchHorizontal,
  Golf: Flag,
  Sauna: Flame,
  Steam: Cloud,
  Unclassified: CircleHelp,
} as const;

export function CategoryIcon({ category, className }: { category: AnyCategory; className?: string }) {
  const Icon = ICONS[category] ?? CircleHelp;
  return <Icon className={className} aria-hidden />;
}
