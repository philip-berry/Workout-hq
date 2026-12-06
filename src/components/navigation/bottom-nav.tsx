"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, BarChart3, CalendarDays, Dumbbell, Flag, HeartPulse } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/today", label: "Today", icon: CalendarDays },
  { href: "/train", label: "Train", icon: Dumbbell },
  { href: "/history", label: "History", icon: Activity },
  { href: "/golf", label: "Golf", icon: Flag },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/recovery", label: "Recovery", icon: HeartPulse },
] as const;

export function BottomNav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/85 backdrop-blur-xl pb-safe supports-[backdrop-filter]:bg-background/70"
    >
      <ul className="mx-auto grid max-w-2xl grid-cols-6">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = path === href || path.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-6" strokeWidth={active ? 2.4 : 1.8} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
