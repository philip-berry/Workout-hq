"use client";
import { BottomNav } from "@/components/navigation/bottom-nav";
import { ActiveWorkoutBanner } from "@/components/navigation/active-workout-banner";
import { useAuth } from "@/components/providers";
import { DraftSyncer } from "@/components/workouts/draft-syncer";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading || !user) {
    return <div className="flex min-h-dvh items-center justify-center text-muted-foreground">Loading…</div>;
  }
  return (
    <div className="min-h-dvh pt-safe">
      <main className="mx-auto w-full max-w-2xl px-4 pb-40">{children}</main>
      <DraftSyncer userId={user.id} />
      <ActiveWorkoutBanner userId={user.id} />
      <BottomNav />
    </div>
  );
}
