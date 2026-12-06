"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MapPin, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { Empty, Section, Stat, fmt } from "@/components/common/ui-bits";
import { TrendLine } from "@/components/charts/charts";
import { ValueBars } from "@/components/charts/history-charts";
import { useAuth, useUser } from "@/components/providers";
import { addGolfCourse, deleteGolfCourse, fetchAllActivities, fetchGolfCourses } from "@/lib/data/queries";
import { golfSummary, groupCourses, mapsSearchUrl, myMapsEmbedUrl, myMapsId, myMapsViewUrl, toRound, type GolfRound } from "@/lib/golf/courses";

const dateFmt = (day: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

export default function GolfPage() {
  const { prefs } = useUser();
  const tz = prefs.timezone;
  const acts = useQuery({ queryKey: ["golf-acts"], queryFn: () => fetchAllActivities({ category: "Golf" }), staleTime: 5 * 60_000 });
  const courses = useQuery({ queryKey: ["golf-courses"], queryFn: fetchGolfCourses, staleTime: 5 * 60_000 });
  const rounds = useMemo(() => (acts.data ?? []).map((a) => toRound(a, tz)), [acts.data, tz]);
  const s = useMemo(() => golfSummary(courses.data ?? [], rounds), [courses.data, rounds]);

  if (acts.isLoading || courses.isLoading) return <><PageHeader title="Golf" /><p className="text-sm text-muted-foreground">Loading golf…</p></>;
  if (acts.error) return <><PageHeader title="Golf" /><p className="text-sm text-destructive">{(acts.error as Error).message}</p></>;

  const listed = courses.data ?? [];

  return (
    <div>
      <PageHeader title="Golf" />
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Courses played" value={listed.length || "—"} sub={listed.length ? `${new Set(listed.map((c) => c.region ?? c.country)).size} states and countries` : undefined} />
        <Stat label="Rounds" value={s.rounds || "—"} sub={s.roundsByYear.length ? `since ${s.roundsByYear[0].year}` : undefined} />
        <Stat label="Average (last 10)" value={s.avg18Recent != null ? fmt(s.avg18Recent, 1) : "—"} sub="18-hole rounds" />
        <Stat label="Best 18" value={s.best18?.score ?? "—"} sub={s.best18 ? `${s.best18.course ?? "—"} · ${dateFmt(s.best18.day)}` : undefined} />
      </div>

      <MapSection mapId={prefs.golfMapId} />

      {s.scores18.length > 1 && (
        <Section title="Scores">
          <div className="rounded-2xl bg-card p-3">
            <TrendLine data={s.scores18.map((r) => ({ label: dateFmt(r.day), value: r.score }))} />
            <p className="mt-1 text-xs text-muted-foreground">18-hole rounds with a score. Nine-hole and partial rounds are left out.</p>
          </div>
        </Section>
      )}

      {s.roundsByYear.length > 0 && (
        <Section title="Rounds per year">
          <div className="rounded-2xl bg-card p-3">
            <ValueBars data={s.roundsByYear.map((y) => ({ key: y.year, label: `’${y.year.slice(2)}`, value: y.rounds }))} unit="rounds" />
          </div>
        </Section>
      )}

      {courses.data === null ? (
        <Section title="Courses"><Empty>The course list needs the golf courses database migration.</Empty></Section>
      ) : (
        <CourseList summary={s} />
      )}

      <RecentRounds rounds={rounds} />
    </div>
  );
}

function MapSection({ mapId }: { mapId: string | null }) {
  const { savePrefs } = useAuth();
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const save = async (id: string | null) => {
    setErr(null);
    try { await savePrefs({ golfMapId: id }); setEditing(false); setLink(""); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Section
      title="Map"
      action={mapId && !editing ? <button type="button" className="text-sm text-primary" onClick={() => setEditing(true)}>Change</button> : undefined}
    >
      {mapId && !editing ? (
        <div className="overflow-hidden rounded-2xl bg-card">
          <iframe title="Golf courses map" src={myMapsEmbedUrl(mapId)} className="h-80 w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          <a href={myMapsViewUrl(mapId)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 py-2.5 text-sm text-primary">
            Open in Google Maps <ExternalLink className="size-3.5" />
          </a>
        </div>
      ) : (
        <form
          className="rounded-2xl bg-card p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const id = myMapsId(link);
            if (!id) return setErr("That doesn't look like a Google My Maps link or embed code (it should contain /maps/d/ and mid=).");
            void save(id);
          }}
        >
          <label className="text-sm font-medium" htmlFor="mymaps">Google My Maps link or embed code</label>
          <input id="mymaps" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste the map link or <iframe …> code" className="mt-1 h-11 w-full rounded-xl border border-input bg-transparent px-3 outline-none focus:border-ring" />
          <p className="mt-1 text-xs text-muted-foreground">In My Maps, choose Share and allow anyone with the link to view, or the map can&apos;t show here.</p>
          {err && <p className="mt-1 text-xs text-destructive">{err}</p>}
          <div className="mt-2 flex gap-2">
            <button type="submit" className="h-10 flex-1 rounded-xl bg-primary font-semibold text-primary-foreground">Save map</button>
            {mapId && <button type="button" onClick={() => { setEditing(false); setErr(null); }} className="h-10 rounded-xl bg-secondary px-4">Cancel</button>}
            {mapId && <button type="button" onClick={() => void save(null)} className="h-10 rounded-xl bg-secondary px-4 text-destructive">Remove</button>}
          </div>
        </form>
      )}
    </Section>
  );
}

function CourseList({ summary }: { summary: ReturnType<typeof golfSummary> }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState<{ name: string; region: string; country: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const groups = groupCourses(summary.courses);
  const refresh = () => qc.invalidateQueries({ queryKey: ["golf-courses"] });
  const add = async () => {
    if (!adding?.name.trim()) return;
    setErr(null);
    try { await addGolfCourse({ name: adding.name, region: adding.region || null, country: adding.country || "United States of America" }); setAdding(null); await refresh(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <>
      <Section
        title={`Courses (${summary.courses.length})`}
        action={<button type="button" className="flex items-center gap-1 text-sm text-primary" onClick={() => setAdding({ name: "", region: "", country: "United States of America" })}><Plus className="size-4" />Add</button>}
      >
        {adding && (
          <form className="mb-3 grid gap-2 rounded-2xl bg-card p-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <input aria-label="Course name" required value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} placeholder="Course name" className="h-10 rounded-xl border border-input bg-transparent px-3" />
            <div className="grid grid-cols-2 gap-2">
              <input aria-label="State or region" value={adding.region} onChange={(e) => setAdding({ ...adding, region: e.target.value })} placeholder="State / region" className="h-10 rounded-xl border border-input bg-transparent px-3" />
              <input aria-label="Country" value={adding.country} onChange={(e) => setAdding({ ...adding, country: e.target.value })} placeholder="Country" className="h-10 rounded-xl border border-input bg-transparent px-3" />
            </div>
            {err && <p className="text-xs text-destructive">{err}</p>}
            <div className="flex gap-2">
              <button type="submit" className="h-10 flex-1 rounded-xl bg-primary font-semibold text-primary-foreground">Save course</button>
              <button type="button" onClick={() => setAdding(null)} className="h-10 rounded-xl bg-secondary px-4">Cancel</button>
            </div>
          </form>
        )}
        {!groups.length ? (
          <Empty>No courses yet. Add the courses you&apos;ve played.</Empty>
        ) : (
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g.country}>
                <h3 className="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.country}</h3>
                <div className="space-y-2">
                  {g.regions.map((r) => (
                    <div key={r.region ?? "-"} className="rounded-2xl bg-card">
                      {(r.region || g.regions.length > 1) && (
                        <p className="flex justify-between border-b border-border px-3 py-2 text-sm font-semibold">
                          <span>{r.region ?? "Other"}</span><span className="tabular text-muted-foreground">{r.rows.length}</span>
                        </p>
                      )}
                      <ul className="divide-y divide-border">
                        {r.rows.map(({ course: c, played, best18, last }) => (
                          <li key={c.id} className="flex items-center gap-2 px-3 py-2.5">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{c.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {played ? `${played} ${played === 1 ? "round" : "rounds"} in the app` : "No rounds in the app"}
                                {best18 != null ? ` · best ${best18}` : ""}
                                {last ? ` · last ${dateFmt(last)}` : ""}
                              </p>
                            </div>
                            <a href={mapsSearchUrl(c)} target="_blank" rel="noopener noreferrer" aria-label={`${c.name} on Google Maps`} className="flex size-9 items-center justify-center rounded-full bg-secondary"><MapPin className="size-4" /></a>
                            <button
                              type="button"
                              aria-label={`Remove ${c.name}`}
                              className="flex size-9 items-center justify-center rounded-full text-muted-foreground"
                              onClick={async () => { if (confirm(`Remove ${c.name} from your course list? Your rounds are not affected.`)) { await deleteGolfCourse(c.id); await refresh(); } }}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
      {summary.unlisted.length > 0 && (
        <Section title="In your rounds, not on your list">
          <ul className="divide-y divide-border rounded-2xl bg-card">
            {summary.unlisted.map((u) => (
              <li key={u.name} className="flex items-center gap-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{u.name}</p>
                  <p className="text-xs text-muted-foreground">{u.played} {u.played === 1 ? "round" : "rounds"} · last {dateFmt(u.last)}</p>
                </div>
                <button type="button" className="h-9 rounded-full bg-secondary px-3 text-sm" onClick={() => { setAdding({ name: u.name, region: "", country: "United States of America" }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Add</button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function RecentRounds({ rounds }: { rounds: GolfRound[] }) {
  const recent = [...rounds].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 15);
  if (!recent.length) return <Section title="Recent golf"><Empty>No golf logged yet.</Empty></Section>;
  return (
    <Section title="Recent golf">
      <ul className="divide-y divide-border rounded-2xl bg-card">
        {recent.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{r.sessionType === "range" ? "Driving range" : r.sessionType === "practice" ? "Practice" : r.course ?? "Round"}</p>
              <p className="text-xs text-muted-foreground">{dateFmt(r.day)}{r.holes ? ` · ${r.holes} holes` : ""}{r.seconds ? ` · ${fmt(r.seconds / 3600, 1)} h` : ""}</p>
            </div>
            <div className="text-right">
              <p className="tabular text-lg font-semibold">{r.score ?? "—"}</p>
              {r.score != null && r.par != null && <p className="tabular text-xs text-muted-foreground">{r.score - r.par >= 0 ? "+" : ""}{r.score - r.par}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
