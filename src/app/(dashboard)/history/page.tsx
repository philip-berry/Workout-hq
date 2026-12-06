"use client";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { BarChart3, CalendarDays, ChevronLeft, ChevronRight, List, Search } from "lucide-react";
import { HistoryOverview } from "@/components/history/history-overview";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { ActivityList } from "@/components/common/activity-list";
import { Empty, Section } from "@/components/common/ui-bits";
import { useUser } from "@/components/providers";
import { ALL_CATEGORIES, CATEGORY_META, type AnyCategory } from "@/lib/activities/categories";
import { fetchActivities, fetchLegacySessions, searchExerciseActivityIds } from "@/lib/data/queries";
import { getSupabase } from "@/lib/supabase/client";
import { localDateKey, todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

const PAGE = 30;

export default function HistoryPage() {
  const { prefs } = useUser();
  const tz = prefs.timezone;
  const [view, setView] = useState<"overview" | "list" | "calendar">("overview");
  const [cat, setCat] = useState<AnyCategory | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [term, setTerm] = useState("");
  const [submitted, setSubmitted] = useState("");

  const searchIds = useQuery({ queryKey: ["search", submitted], queryFn: () => searchExerciseActivityIds(submitted), enabled: !!submitted });
  const filters = { cat, from, to, ids: submitted ? searchIds.data : undefined };
  const list = useInfiniteQuery({
    queryKey: ["history", filters],
    enabled: !submitted || searchIds.isSuccess,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      filters.ids && filters.ids.length === 0
        ? Promise.resolve([])
        : fetchActivities({
            category: cat,
            from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
            to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
            ids: filters.ids?.slice(0, 300),
            limit: PAGE,
            offset: pageParam,
          }),
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
  });
  const items = list.data?.pages.flat() ?? [];

  return (
    <div>
      <PageHeader title="History" />
      <div className="mb-4 flex gap-1 rounded-xl bg-secondary p-1" role="tablist" aria-label="History view">
        {([["overview", "Overview", BarChart3], ["list", "List", List], ["calendar", "Calendar", CalendarDays]] as const).map(([k, label, Icon]) => (
          <button key={k} role="tab" type="button" aria-selected={view === k} onClick={() => setView(k)} className={cn("flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-medium", view === k ? "bg-background shadow" : "text-muted-foreground")}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>
      {view === "overview" ? (
        <HistoryOverview tz={tz} units={prefs.units} />
      ) : view === "calendar" ? (
        <CalendarView tz={tz} onPickDay={(d) => { setFrom(d); setTo(d); setView("list"); }} />
      ) : (
        <>
          <form onSubmit={(e) => { e.preventDefault(); setSubmitted(term.trim()); }} className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input type="search" value={term} onChange={(e) => { setTerm(e.target.value); if (!e.target.value) setSubmitted(""); }} placeholder="Search exercises (e.g. bench press)" className="h-11 w-full rounded-xl border border-input bg-transparent pl-9 pr-3 outline-none focus:border-ring" />
          </form>
          <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1">
            <Chip active={!cat} onClick={() => setCat(null)}>All</Chip>
            {ALL_CATEGORIES.map((c) => (
              <Chip key={c} active={cat === c} onClick={() => setCat(cat === c ? null : c)}>{CATEGORY_META[c].label}</Chip>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="text-xs text-muted-foreground">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-input bg-transparent px-2 text-foreground" /></label>
            <label className="text-xs text-muted-foreground">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-input bg-transparent px-2 text-foreground" /></label>
            {(from || to) && <button type="button" onClick={() => { setFrom(""); setTo(""); }} className="h-10 rounded-xl bg-secondary px-3 text-sm">Clear</button>}
          </div>
          <div className="mt-4">
            {list.isLoading || (submitted && searchIds.isLoading) ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : list.error ? (
              <p className="text-sm text-destructive">{(list.error as Error).message}</p>
            ) : items.length === 0 ? (
              <Empty>No activities match.</Empty>
            ) : (
              <>
                <ActivityList items={items} units={prefs.units} tz={tz} />
                {list.hasNextPage && (
                  <button type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage} className="mt-3 h-11 w-full rounded-xl bg-secondary font-semibold">
                    {list.isFetchingNextPage ? "Loading…" : "Load more"}
                  </button>
                )}
              </>
            )}
          </div>
          <LegacySection />
        </>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn("h-9 shrink-0 rounded-full px-3.5 text-sm font-medium", active ? "bg-primary text-primary-foreground" : "bg-secondary")}>
      {children}
    </button>
  );
}

function CalendarView({ tz, onPickDay }: { tz: string; onPickDay: (d: string) => void }) {
  const today = todayKey(tz);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const acts = useQuery({
    queryKey: ["calendar", month],
    queryFn: () =>
      fetchActivities({
        from: new Date(Date.UTC(y, m - 1, 1) - 86400000 * 2).toISOString(),
        to: new Date(Date.UTC(y, m, 1) + 86400000 * 2).toISOString(),
        completedOnly: true,
      }),
  });
  const byDay = useMemo(() => {
    const map = new Map<string, Set<AnyCategory>>();
    for (const a of acts.data ?? []) {
      const k = localDateKey(a.started_at, tz);
      (map.get(k) ?? map.set(k, new Set()).get(k)!).add(a.category);
    }
    return map;
  }, [acts.data, tz]);
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  return (
    <div className="rounded-2xl bg-card p-3">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="flex size-10 items-center justify-center rounded-full bg-secondary"><ChevronLeft className="size-5" /></button>
        <p className="font-semibold">{new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(first)}</p>
        <button type="button" aria-label="Next month" onClick={() => shift(1)} className="flex size-10 items-center justify-center rounded-full bg-secondary"><ChevronRight className="size-5" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }).map((_, i) => <span key={`l${i}`} />)}
        {Array.from({ length: daysIn }).map((_, i) => {
          const key = `${month}-${String(i + 1).padStart(2, "0")}`;
          const cats = [...(byDay.get(key) ?? [])];
          return (
            <button key={key} type="button" disabled={!cats.length} onClick={() => onPickDay(key)} className={cn("flex aspect-square flex-col items-center justify-center rounded-xl text-sm", key === today && "ring-1 ring-primary", cats.length ? "bg-secondary font-semibold" : "text-muted-foreground")}>
              {i + 1}
              <span className="mt-0.5 flex gap-0.5">
                {cats.slice(0, 4).map((c) => <span key={c} className="size-1.5 rounded-full" style={{ background: `var(--cat-${c.toLowerCase()}, var(--muted-foreground))` }} />)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LegacySection() {
  const q = useQuery({ queryKey: ["legacy"], queryFn: fetchLegacySessions });
  if (!q.data?.length) return null;
  return (
    <Section title={`Prototype log (${q.data.length})`}>
      <p className="mb-2 text-xs text-muted-foreground">Entries from the original prototype (workout_sessions). Preserved read-only until migrated.</p>
      <ul className="divide-y rounded-2xl bg-card text-sm">
        {q.data.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
            <span className="min-w-0">
              <span className="block truncate font-medium">{x.title}</span>
              <span className="text-xs text-muted-foreground">{x.date} · {x.category}{x.minutes ? ` · ${x.minutes} min` : ""}{x.yards ? ` · ${x.yards} yd` : ""}{x.completed ? "" : " · planned"}</span>
            </span>
            <button
              type="button"
              className="text-xs text-destructive"
              onClick={async () => {
                if (!confirm(`Delete prototype entry "${x.title}"?`)) return;
                const r = await getSupabase().from("workout_sessions").delete().eq("id", x.id);
                if (r.error) alert(r.error.message);
                else void q.refetch();
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
