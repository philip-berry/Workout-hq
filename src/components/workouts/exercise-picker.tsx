"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { STRENGTH_LIBRARY, type LibraryExercise } from "@/lib/exercises/library";
import { distinctExerciseNames } from "@/lib/data/queries";
import type { BlockKind } from "@/lib/workout/types";
import { cn } from "@/lib/utils";

const KINDS: Array<{ value: BlockKind; label: string }> = [
  { value: "weighted", label: "Weighted" },
  { value: "bodyweight", label: "Bodyweight" },
  { value: "assisted", label: "Assisted" },
  { value: "timed", label: "Timed" },
];

export function ExercisePicker({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (ex: { name: string; kind: BlockKind; muscles?: string[]; equipment?: string; unilateral?: boolean }) => void;
}) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<BlockKind>("weighted");
  const history = useQuery({ queryKey: ["exercise-names"], queryFn: distinctExerciseNames, enabled: open, staleTime: 300_000 });

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const lib: LibraryExercise[] = STRENGTH_LIBRARY.filter(
      (e) => !term || e.name.toLowerCase().includes(term) || e.muscles.some((m) => m.toLowerCase().includes(term)) || e.equipment.toLowerCase().includes(term),
    );
    const libNames = new Set(STRENGTH_LIBRARY.map((e) => e.name.toLowerCase()));
    const mine = (history.data ?? []).filter((n) => !libNames.has(n.toLowerCase()) && (!term || n.toLowerCase().includes(term))).slice(0, 30);
    return { lib, mine };
  }, [q, history.data]);

  const exact = [...STRENGTH_LIBRARY.map((e) => e.name), ...(history.data ?? [])].some((n) => n.toLowerCase() === q.trim().toLowerCase());

  const pick = (ex: Parameters<typeof onPick>[0]) => {
    onPick(ex);
    setQ("");
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-[88dvh] rounded-t-3xl pb-safe">
        <SheetHeader>
          <SheetTitle>Add exercise</SheetTitle>
        </SheetHeader>
        <div className="flex h-full min-h-0 flex-col gap-3 px-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search exercise, muscle or equipment"
              className="h-12 w-full rounded-xl border border-input bg-transparent pl-9 pr-3 outline-none focus:border-ring"
            />
          </div>
          {q.trim() && !exact && (
            <div className="rounded-xl bg-secondary p-3">
              <p className="mb-2 text-sm">Create custom exercise “{q.trim()}”</p>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {KINDS.map((k) => (
                  <button key={k.value} type="button" onClick={() => setKind(k.value)} className={cn("h-9 rounded-full px-3 text-sm", kind === k.value ? "bg-primary text-primary-foreground" : "bg-background")}>
                    {k.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => pick({ name: q.trim(), kind })} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground">
                <Plus className="size-4" /> Add
              </button>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto pb-24">
            {results.mine.length > 0 && <p className="mb-1 mt-2 text-xs font-semibold uppercase text-muted-foreground">From your history</p>}
            {results.mine.map((n) => (
              <button key={n} type="button" onClick={() => pick({ name: n, kind: "weighted" })} className="flex w-full items-center justify-between border-b py-3 text-left">
                <span className="font-medium">{n}</span>
              </button>
            ))}
            <p className="mb-1 mt-3 text-xs font-semibold uppercase text-muted-foreground">Library</p>
            {results.lib.map((e) => (
              <button key={e.name} type="button" onClick={() => pick({ name: e.name, kind: e.kind, muscles: e.muscles, equipment: e.equipment, unilateral: e.unilateral })} className="flex w-full items-center justify-between border-b py-3 text-left">
                <span>
                  <span className="block font-medium">{e.name}</span>
                  <span className="text-xs text-muted-foreground">{e.muscles.join(", ")} · {e.equipment}</span>
                </span>
                <span className="text-xs capitalize text-muted-foreground">{e.kind}</span>
              </button>
            ))}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
