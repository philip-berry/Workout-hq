"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { History, PenLine, Play, Repeat } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { CategoryDot, Empty, Section } from "@/components/common/ui-bits";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useUser } from "@/components/providers";
import { useStartWorkout } from "@/hooks/use-start-workout";
import { ACTIVITY_CATEGORIES, CATEGORY_META, type ActivityCategory } from "@/lib/activities/categories";
import { fetchActivities, fetchActivity, hasFoundationMigration } from "@/lib/data/queries";
import { getSupabase } from "@/lib/supabase/client";
import { formatDay } from "@/lib/dates";
import { blocksForRepeat, blocksFromStructure } from "@/lib/workout/start";
import { templateStructureSchema } from "@/lib/validation/schemas";

interface TemplateRow { id: string; name: string; category: ActivityCategory; structure: unknown }

export default function TrainPage() {
  const { prefs } = useUser();
  const start = useStartWorkout();
  const [cat, setCat] = useState<ActivityCategory | null>(null);

  const migrated = useQuery({ queryKey: ["migrated"], queryFn: hasFoundationMigration, staleTime: Infinity });
  const templates = useQuery({
    queryKey: ["templates"],
    enabled: migrated.data === true,
    queryFn: async () => {
      const r = await getSupabase().from("workout_templates").select("id,name,category,structure").order("name");
      if (r.error) throw new Error(r.error.message);
      return r.data as TemplateRow[];
    },
  });
  const recent = useQuery({
    queryKey: ["recent-by-cat", cat],
    enabled: !!cat,
    queryFn: () => fetchActivities({ category: cat, completedOnly: true, limit: 5 }),
  });

  async function repeat(id: string, c: ActivityCategory, title: string | null) {
    const { sets, activity } = await fetchActivity(id);
    const keep = Object.fromEntries(Object.entries(activity?.metrics ?? {}).filter(([k]) => ["pool_length", "pool_unit", "environment", "course", "holes", "par", "transport", "session_type", "timing", "context"].includes(k)));
    start({ category: c, title: title ?? c, blocks: blocksForRepeat(sets), metrics: keep });
  }

  return (
    <div>
      <PageHeader title="Train" eyebrow="Start an activity" />
      <Link href="/log" className="mb-4 flex items-center justify-between rounded-2xl bg-card p-4 text-sm"><span><span className="block font-semibold">Already trained?</span><span className="text-muted-foreground">Log it by typing what you did</span></span><span className="font-semibold text-primary">Log from text</span></Link>
      <div className="grid grid-cols-2 gap-3">
        {ACTIVITY_CATEGORIES.map((c) => (
          <button key={c} type="button" onClick={() => setCat(c)} className="flex flex-col items-start gap-3 rounded-2xl bg-card p-4 text-left active:scale-[0.98]">
            <CategoryDot category={c} className="size-11" />
            <span>
              <span className="block text-lg font-semibold">{CATEGORY_META[c].label}</span>
              <span className="text-xs text-muted-foreground">{CATEGORY_META[c].blurb}</span>
            </span>
          </button>
        ))}
      </div>

      <Sheet open={!!cat} onOpenChange={(o) => !o && setCat(null)}>
        <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-3xl pb-safe">
          {cat && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-3 text-xl">
                  <CategoryDot category={cat} /> {CATEGORY_META[cat].label}
                </SheetTitle>
              </SheetHeader>
              <div className="space-y-2 px-4 pb-8">
                <button type="button" onClick={() => start({ category: cat, title: CATEGORY_META[cat].label })} className="flex h-16 w-full items-center gap-3 rounded-2xl bg-primary px-5 text-lg font-semibold text-primary-foreground">
                  <Play className="size-6" /> Start now
                </button>
                <button type="button" onClick={() => start({ category: cat, title: CATEGORY_META[cat].label, mode: "manual" })} className="flex h-14 w-full items-center gap-3 rounded-2xl bg-secondary px-5 font-semibold">
                  <PenLine className="size-5" /> Log a past {CATEGORY_META[cat].label.toLowerCase()} session
                </button>

                <Section title="Templates" className="mt-5">
                  {migrated.data === false ? (
                    <Empty>Templates become available once the database migration is applied (see Settings → Status).</Empty>
                  ) : (templates.data ?? []).filter((t) => t.category === cat).length === 0 ? (
                    <Empty>No {CATEGORY_META[cat].label.toLowerCase()} templates yet. Save one from a finished workout.</Empty>
                  ) : (
                    <div className="space-y-1.5">
                      {(templates.data ?? []).filter((t) => t.category === cat).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            const parsed = templateStructureSchema.safeParse(t.structure);
                            start({ category: cat, title: t.name, blocks: parsed.success ? blocksFromStructure(parsed.data) : [] });
                          }}
                          className="flex h-12 w-full items-center justify-between rounded-xl bg-secondary px-4 font-medium"
                        >
                          {t.name} <Play className="size-4" />
                        </button>
                      ))}
                    </div>
                  )}
                </Section>

                <Section title="Repeat a previous workout">
                  {recent.isLoading ? (
                    <p className="text-sm text-muted-foreground">Loading…</p>
                  ) : !recent.data?.length ? (
                    <Empty>No previous {CATEGORY_META[cat].label.toLowerCase()} activities.</Empty>
                  ) : (
                    <div className="space-y-1.5">
                      {recent.data.map((a) => (
                        <button key={a.id} type="button" onClick={() => void repeat(a.id, cat, a.title)} className="flex h-14 w-full items-center justify-between rounded-xl bg-secondary px-4 text-left">
                          <span>
                            <span className="block font-medium">{a.title}</span>
                            <span className="text-xs text-muted-foreground">{formatDay(a.started_at, prefs.timezone)}</span>
                          </span>
                          <Repeat className="size-4 text-muted-foreground" />
                        </button>
                      ))}
                    </div>
                  )}
                </Section>
                <p className="flex items-center gap-1.5 pt-2 text-xs text-muted-foreground"><History className="size-3.5" /> Every activity stays independent — log strength, then mobility, then steam as separate sessions.</p>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
