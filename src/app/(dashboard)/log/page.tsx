"use client";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Mic, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { CategoryDot } from "@/components/common/ui-bits";
import { useUser } from "@/components/providers";
import { CATEGORY_META } from "@/lib/activities/categories";
import { exerciseNameCounts } from "@/lib/data/queries";
import { formatDay } from "@/lib/dates";
import { STRENGTH_LIBRARY } from "@/lib/exercises/library";
import { parseWorkoutText, summarize, toActivityInputs } from "@/lib/nl/parse-workout";
import { kgToDisplay, metersToDisplay } from "@/lib/units";
import { cn } from "@/lib/utils";

const STORE = "whq:quicklog:text";
const EXAMPLE = `today
stairstepper 10 min 467 steps
Bench press - 3x10 @ 135
foam roller circuit - back, glutes, hamstrings, quads, calfs
leg press machine 1 set at 270 25 reps`;

interface Saved { id: string; category: string; title: string; created: boolean }

export default function LogFromTextPage() {
  const { prefs } = useUser();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved[] | null>(null);

  // Keep unsent text on the device so nothing is lost if the app closes or the save fails.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore unsent text once
    setText(localStorage.getItem(STORE) ?? "");
  }, []);
  useEffect(() => {
    if (text) localStorage.setItem(STORE, text);
    else localStorage.removeItem(STORE);
  }, [text]);

  const known = useQuery({
    queryKey: ["exercise-name-counts"],
    queryFn: async () => {
      const mine = await exerciseNameCounts();
      const have = new Set(mine.map((x) => x.name));
      return [...mine, ...STRENGTH_LIBRARY.filter((e) => !have.has(e.name)).map((e) => ({ name: e.name, count: 0 }))];
    },
    staleTime: 10 * 60_000,
  });

  const parsed = useMemo(
    () => (text.trim() ? parseWorkoutText(text, { timeZone: prefs.timezone, units: prefs.units, known: known.data ?? [] }) : null),
    [text, prefs, known.data],
  );
  const groups = useMemo(() => (parsed?.entries.length ? toActivityInputs(parsed, { timeZone: prefs.timezone, groupId: "preview" }) : []), [parsed, prefs.timezone]);
  const lines = parsed ? summarize(parsed, (kg) => `${kgToDisplay(kg, prefs.units.weight)} ${prefs.units.weight}`, (m) => `${metersToDisplay(m, prefs.units.distance)} ${prefs.units.distance}`) : [];

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const r = await fetch("/api/v1/activities/from-text", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, timezone: prefs.timezone }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error?.message ?? `Save failed (${r.status})`);
      setSaved(j.data.activities);
      setText("");
      void qc.invalidateQueries();
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : "You're offline. Your text is kept on this device; save again when you're back online.");
    }
    setSaving(false);
  }

  return (
    <div>
      <PageHeader title="Log from text" eyebrow="Type or dictate" />
      {saved && (
        <div className="mb-4 rounded-2xl border border-primary/30 bg-primary/10 p-4" role="status">
          <p className="flex items-center gap-2 font-semibold"><Check className="size-5 text-primary" />{saved.some((s) => s.created) ? "Saved" : "Already saved earlier — nothing duplicated"}</p>
          <ul className="mt-2 space-y-1 text-sm">
            {saved.map((s) => <li key={s.id}><Link className="text-primary underline-offset-2 hover:underline" href={`/history/${s.id}`}>{s.title}</Link> <span className="text-muted-foreground">· {s.category}</span></li>)}
          </ul>
        </div>
      )}
      <label htmlFor="nl" className="sr-only">Workout description</label>
      <textarea
        id="nl"
        value={text}
        onChange={(e) => { setText(e.target.value); setSaved(null); }}
        rows={7}
        placeholder={EXAMPLE}
        autoCapitalize="sentences"
        className="w-full rounded-2xl border border-input bg-card p-4 text-[16px] leading-relaxed outline-none placeholder:text-muted-foreground/60 focus:border-ring"
      />
      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Mic className="size-3.5" />One exercise per line. Tap the microphone on your keyboard to dictate. Weights without a unit are in {prefs.units.weight}.</p>
      {!text && (
        <button type="button" onClick={() => setText(EXAMPLE)} className="mt-3 flex items-center gap-1.5 text-sm text-primary"><Sparkles className="size-4" />Try the example</button>
      )}

      {parsed && (
        <section className="mt-5" aria-live="polite">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">What I understood</h2>
            <span className="text-xs text-muted-foreground">{formatDay(`${parsed.date}T12:00:00Z`, "UTC", { weekday: "short", month: "short", day: "numeric" })}{parsed.time ? ` · ${parsed.time}` : ""}</span>
          </div>
          {groups.map((g) => (
            <div key={g.category} className="mb-2 rounded-2xl bg-card p-3">
              <div className="mb-2 flex items-center gap-2">
                <CategoryDot category={g.category} className="size-7 rounded-lg" />
                <p className="text-sm font-semibold">{CATEGORY_META[g.category].label}</p>
              </div>
              <ul className="space-y-1.5">
                {parsed.entries.map((e, i) => (e.category === g.category ? (
                  <li key={i} className="text-sm">
                    <span className="font-medium">{lines[i].split(" — ")[0]}</span>
                    {lines[i].includes(" — ") && <span className="text-muted-foreground"> — {lines[i].split(" — ").slice(1).join(" — ")}</span>}
                    {e.match === "new" && <span className="ml-1.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">new name</span>}
                    {e.match !== "exact" && e.match !== "new" && normalize(e.source) !== normalize(e.name) && <span className="block text-xs text-muted-foreground">from “{e.source}”</span>}
                  </li>
                ) : null))}
              </ul>
            </div>
          ))}
          {groups.length > 1 && <p className="text-xs text-muted-foreground">Saved as {groups.length} linked activities that count as one session.</p>}
          {parsed.unparsed.map((u) => <p key={u} className="text-sm text-destructive">Not understood: “{u}”</p>)}
          {parsed.warnings.map((w) => <p key={w} className="text-sm text-muted-foreground">{w}</p>)}
          {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
          <button type="button" onClick={save} disabled={saving || !parsed.entries.length} className={cn("mt-3 h-14 w-full rounded-2xl bg-primary text-lg font-semibold text-primary-foreground disabled:opacity-50")}>
            {saving ? "Saving…" : "Save workout"}
          </button>
        </section>
      )}
    </div>
  );
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
