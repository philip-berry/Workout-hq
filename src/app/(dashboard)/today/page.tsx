"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Flame, HeartPulse, Play, Plus, MessageSquareText } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { ActivityList } from "@/components/common/activity-list";
import { MuscleRecoveryCard } from "@/components/recovery/muscle-recovery";
import { CategoryDot, Empty, Section, Stat, fmt } from "@/components/common/ui-bits";
import { useUser } from "@/components/providers";
import { useStartWorkout } from "@/hooks/use-start-workout";
import { ACTIVITY_CATEGORIES, CATEGORY_META, isActivityCategory } from "@/lib/activities/categories";
import { fetchActivities, fetchRecovery, fetchSetsForActivities, hasFoundationMigration } from "@/lib/data/queries";
import { setsByActivity, summarize } from "@/lib/analytics/summary";
import { addDays, localDateKey, streakDays, todayKey, weekStartKey } from "@/lib/dates";
import { getSupabase } from "@/lib/supabase/client";
import { kgToDisplay, metersToDisplay, metersToSwim } from "@/lib/units";
import { templateStructureSchema } from "@/lib/validation/schemas";
import { blocksFromStructure } from "@/lib/workout/start";

function greeting(tz: string) {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

interface Planned { id: string; title: string; category: string; objective: string | null; estimated_minutes: number | null; structure: unknown; status: string }

export default function TodayPage() {
  const { user, prefs } = useUser();
  const start = useStartWorkout();
  const tz = prefs.timezone;
  const today = todayKey(tz);
  const weekStart = weekStartKey(today);
  // fetch from 90 days back for the streak; summarise this week
  const since = new Date(Date.parse(`${addDays(today, -90)}T00:00:00Z`) - 86400000).toISOString();

  const acts = useQuery({ queryKey: ["activities", "since", since], queryFn: () => fetchActivities({ from: since, limit: 1000 }) });
  const weekActs = (acts.data ?? []).filter((a) => localDateKey(a.started_at, tz) >= weekStart);
  const strengthIds = weekActs.filter((a) => a.category === "Strength").map((a) => a.id);
  const sets = useQuery({ queryKey: ["sets", strengthIds], queryFn: () => fetchSetsForActivities(strengthIds), enabled: acts.isSuccess });
  const recovery = useQuery({ queryKey: ["recovery", 7], queryFn: () => fetchRecovery(7) });
  const migrated = useQuery({ queryKey: ["migrated"], queryFn: hasFoundationMigration, staleTime: Infinity });
  const planned = useQuery({
    queryKey: ["planned", today],
    enabled: migrated.data === true,
    queryFn: async () => {
      const r = await getSupabase().from("planned_workouts").select("id,title,category,objective,estimated_minutes,structure,status").eq("scheduled_on", today).order("created_at");
      if (r.error) throw new Error(r.error.message);
      return r.data as Planned[];
    },
  });

  const s = summarize(weekActs, setsByActivity(sets.data ?? []), tz);
  const activeDays = new Set((acts.data ?? []).filter((a) => a.completed).map((a) => localDateKey(a.started_at, tz)));
  const streak = streakDays(activeDays, today);
  const checkedIn = recovery.data?.find((r) => r.date === today);
  const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(new Date());
  const recoveryMin = (s.minutesByCategory.Sauna ?? null) != null || (s.minutesByCategory.Steam ?? null) != null ? (s.minutesByCategory.Sauna ?? 0) + (s.minutesByCategory.Steam ?? 0) : null;
  const name = (user.user_metadata?.whq_prefs?.displayName as string | undefined) ?? "";

  return (
    <div>
      <PageHeader title={`${greeting(tz)}${name ? `, ${name}` : ""}`} eyebrow={dateLabel} />

      <Section title="Today's plan" className="mt-2">
        {planned.data?.filter((p) => p.status === "planned").length ? (
          <div className="space-y-2">
            {planned.data.filter((p) => p.status === "planned").map((p) => (
              <div key={p.id} className="rounded-2xl bg-card p-4">
                <div className="flex items-center gap-3">
                  {isActivityCategory(p.category) && <CategoryDot category={p.category} />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-semibold">{p.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{[p.objective, p.estimated_minutes ? `~${p.estimated_minutes} min` : null].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isActivityCategory(p.category)) return;
                    const parsed = templateStructureSchema.safeParse(p.structure);
                    start({ category: p.category, title: p.title, blocks: parsed.success ? blocksFromStructure(parsed.data) : [], plannedWorkoutId: p.id });
                  }}
                  className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-lg font-semibold text-primary-foreground"
                >
                  <Play className="size-5" /> Start workout
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-card p-4">
            <p className="text-sm text-muted-foreground">{migrated.data === false ? "Planned workouts appear here once the database migration is applied." : "Nothing planned for today."}</p>
            <Link href="/train" className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-lg font-semibold text-primary-foreground">
              <Play className="size-5" /> Start a workout
            </Link>
          </div>
        )}
      </Section>

      {!checkedIn && (
        <Link href="/recovery" className="mt-4 flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4">
          <HeartPulse className="size-6 text-primary" />
          <span className="flex-1">
            <span className="block font-semibold">Daily check-in</span>
            <span className="text-xs text-muted-foreground">How are energy, soreness and stiffness today?</span>
          </span>
        </Link>
      )}

      <Section title="Recovery">
        <MuscleRecoveryCard />
      </Section>

      <Section title="This week">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Activities" value={s.activities} sub={`${s.activeDays} active day${s.activeDays === 1 ? "" : "s"}`} />
          <Stat label="Streak" value={<span className="inline-flex items-center gap-1">{streak}<Flame className="size-5 text-orange-400" /></span>} sub="consecutive days" />
          <Stat label="Strength volume" value={s.strengthVolumeKg != null ? fmt(kgToDisplay(s.strengthVolumeKg, prefs.units.weight, 0)) : "—"} unit={s.strengthVolumeKg != null ? prefs.units.weight : undefined} sub={`${s.workingSets} working sets`} />
          <Stat label="Swimming" value={s.swimM != null ? fmt(metersToSwim(s.swimM, prefs.units.swim)) : "—"} unit={s.swimM != null ? prefs.units.swim : undefined} />
          <Stat label="Run · Ride" value={`${s.runM != null ? fmt(metersToDisplay(s.runM, prefs.units.distance), 1) : "—"} · ${s.cycleM != null ? fmt(metersToDisplay(s.cycleM, prefs.units.distance), 1) : "—"}`} unit={prefs.units.distance} />
          <Stat label="Mobility" value={s.minutesByCategory.Mobility != null ? fmt(s.minutesByCategory.Mobility) : "—"} unit={s.minutesByCategory.Mobility != null ? "min" : undefined} />
          <Stat label="Sauna + steam" value={recoveryMin != null ? fmt(recoveryMin) : "—"} unit={recoveryMin != null ? "min" : undefined} className="col-span-2" />
        </div>
      </Section>

      <Section title="Quick add">
        <Link href="/log" className="mb-2 flex items-center gap-3 rounded-2xl bg-card p-4">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary"><MessageSquareText className="size-5" /></span>
          <span className="flex-1">
            <span className="block font-semibold">Log from text</span>
            <span className="text-xs text-muted-foreground">“Bench press 3x10 @ 135, stairstepper 10 min…”</span>
          </span>
        </Link>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {ACTIVITY_CATEGORIES.map((c) => (
            <button key={c} type="button" onClick={() => start({ category: c, title: CATEGORY_META[c].label })} className="flex shrink-0 flex-col items-center gap-1 rounded-2xl bg-card px-3 py-3 text-xs font-medium">
              <CategoryDot category={c} />
              {CATEGORY_META[c].label.replace(" room", "")}
            </button>
          ))}
          <Link href="/train" className="flex shrink-0 flex-col items-center justify-center gap-1 rounded-2xl bg-card px-4 text-xs font-medium"><Plus className="size-5" />More</Link>
        </div>
      </Section>

      <Section title="Recent activity" action={<Link href="/history" className="text-sm text-primary">See all</Link>}>
        {acts.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : acts.error ? (
          <p className="text-sm text-destructive">{(acts.error as Error).message}</p>
        ) : (acts.data ?? []).length === 0 ? (
          <Empty>No activities yet. Your first workout will appear here.</Empty>
        ) : (
          <ActivityList items={(acts.data ?? []).slice(0, 5)} units={prefs.units} tz={tz} />
        )}
      </Section>

      <Section title="Recommendations">
        <Empty>AI-generated recommendations will appear here when an authorized assistant creates planned workouts through the API.</Empty>
      </Section>
    </div>
  );
}
