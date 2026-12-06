"use client";
import type { LucideIcon } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** Bottom-sheet action menu: big targets, thumb-reachable. */
export function DropdownLite({
  trigger,
  label,
  items,
}: {
  trigger: React.ReactNode;
  label: string;
  items: Array<{ label: string; icon?: LucideIcon; onSelect: () => void; disabled?: boolean; destructive?: boolean }>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger aria-label={label} className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary">
        {trigger}
      </SheetTrigger>
      <SheetContent side="bottom" className="rounded-t-3xl pb-safe">
        <SheetHeader>
          <SheetTitle>{label}</SheetTitle>
        </SheetHeader>
        <div className="grid gap-1.5 px-4 pb-6">
          {items.map(({ label: l, icon: Icon, onSelect, disabled, destructive }) => (
            <button
              key={l}
              type="button"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
              className={cn("flex h-12 items-center gap-3 rounded-xl bg-secondary px-4 text-left font-medium disabled:opacity-40", destructive && "text-destructive")}
            >
              {Icon && <Icon className="size-5" />} {l}
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
