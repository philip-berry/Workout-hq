"use client";
import Link from "next/link";
import { LogOut, Settings, UserRound } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/components/providers";

export function ProfileMenu() {
  const { user, signOut } = useAuth();
  return (
    <Sheet>
      <SheetTrigger
        aria-label="Profile and settings"
        className="flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
      >
        <UserRound className="size-5" />
      </SheetTrigger>
      <SheetContent side="bottom" className="rounded-t-3xl pb-safe">
        <SheetHeader>
          <SheetTitle>Account</SheetTitle>
          <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
        </SheetHeader>
        <div className="grid gap-2 px-4 pb-6">
          <Link href="/settings" className="flex h-12 items-center gap-3 rounded-xl bg-secondary px-4 font-medium">
            <Settings className="size-5" /> Settings
          </Link>
          <button onClick={() => void signOut()} className="flex h-12 items-center gap-3 rounded-xl bg-secondary px-4 font-medium text-destructive">
            <LogOut className="size-5" /> Sign out
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
