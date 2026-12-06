"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { ActivityList } from "@/components/common/activity-list";
import { Empty, Section, Stat, fmt } from "@/components/common/ui-bits";
import { TrendLine } from "@/components/charts/charts";
import { RatingPicker } from "@/components/workouts/rating";
import { NumInput } from "@/components/workouts/num-input";
import { useUser } from "@/components/providers";
import { fetchActivities, fetchRecovery, hasFoundationMigration, type RecoveryRow } from "@/lib/data/queries";
import { readinessEstimate } from "@/lib/analytics/readiness";
import { addDays, todayKey } from "@/lib/dates";
import { getSupabase } from "@/lib/supabase/client";
import { recoveryCreateSchema } from "@/lib/validation/schemas";
import { cn } from "@/lib/utils";
import { MuscleRecoveryPanel } from "@/components/recovery/muscle-recovery";

const CORE = [
  { key: "energy", label: "Energy", hint: "1 = exhausted · 5 = fully charged" },
  { key: "soreness", label: "Overall soreness", hint: "1 = none · 5 = very sore" },
  { key: "hips", label: "Hip stiffness", hint: "1 = loose · 5 = very stiff" },
  { key: "back", label: "Lower-back stiffness", hint: "1 = loose · 5 = very stiff" },
  { key: "shoulders", label: "Shoulder stiffness", hint: "1 = loose · 5 = very stiff" },
] as const;

type Form = Partial<Record<"energy" | "soreness" | "hips" | "back" | "shoulders" | "sleep_quality" | "stress", number | null>> & { sleep_hours?: number | null; notes?: string };

export default function RecoveryPage() {
  const { user, prefs } = useUser();
  const tz = prefs.timezone;
  const today = todayKey(tz);
  const qc = useQueryClient();
  const [date, setDate] = useState(today);
  const [form, setForm] = useState<Form>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [metric, setMetric] = useState<keyof Form>("energy");

  const checkins = useQuery({ queryKey: ["recovery", 90], queryFn: () => fetchRecovery(90) });
  const migrated = useQuery({ queryKey: ["migrated"], queryFn: hasFoundationMigration, staleTime: Infinity });
  const since = new Date(Date.parse(`${addDays(today, -30)}T00:00:00Z`)).toISOString();
  const heat = useQuery({ queryKey: ["recovery-acts", since], queryFn: () => fetchActivities({ from: since, completedOnly: true }) });

  const existing = checkins.data?.find((c) => c.date === date);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the selected day's check-in into the form
    setForm(existing ? { ...existing, notes: existing.notes ?? "" } : {});
  }, [existing, date]);

  async function save() {
    setMsg(null);
    const payload: Record<string, unknown> = { date, energy: form.energy, soreness: form.soreness, hips: form.hips, back: form.back, shoulders: form.shoulders };
    if (migrated.data) Object.assign(payload, { sleep_hours: form.sleep_hours ?? null, sleep_quality: form.sleep_quality ?? null, stress: form.stress ?? null, notes: form.notes?.trim() || null });
    const parsed = recoveryCreateSchema.safeParse(payload);
    if (!parsed.success) return setMsg("Please rate all five core items.");
    setSaving(true);
    const r = await getSupabase().from("recovery_checkins").upsert({ ...payload, user_id: user.id }, { onConflict: "user_id,date" });
    setSaving(false);
    if (r.error) return setMsg(r.error.message);
    setMsg("Check-in saved.");
    void qc.invalidateQueries({ queryKey: ["recovery"] });
  }

  const latest = checkins.data?.[0];
  const ready = latest ? readinessEstimate(latest) : null;
  const trend = (checkins.data ?? []).slice().reverse().map((c: RecoveryRow) => ({ label: c.date.slice(5), value: (c[metric as keyof RecoveryRow] as number | null) ?? null }));
  const heatActs = (heat.data ?? []).filter((a) => a.category === "Sauna" || a.category === "Steam");
  const mob = (heat.data ?? []).filter((a) => a.category === "Mobility");
  const mins = (cat: string) => {
    const xs = (heat.data ?? []).filter((a) => a.category === cat && a.duration_seconds != null);
    return xs.length ? xs.reduce((s, a) => s + a.duration_seconds! / 60, 0) : null;
  };

  return (
    <div>
      <PageHeader title="Recovery" />
      <MuscleRecoveryPanel />
      {ready && latest && (
        <div className="mt-3 rounded-2xl bg-card p-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Readiness estimate · {latest.date === today ? "today" : latest.date}</p>
              <p className="text-4xl font-bold tabular">{ready.score}<span className="text-base text-muted-foreground">/100</span></p>
            </div>
            <details className="text-right text-xs text-muted-foreground">
              <summary className="cursor-pointer">How is this calculated?</summary>
              <p className="mt-2 max-w-64 text-left">An app estimate, not a medical assessment: the average of your check-in ratings (stiffness and soreness inverted so higher is better), scaled to 0–100.</p>
              <ul className="mt-1 text-left">{ready.parts.map((p) => <li key={p.label}>{p.label}: {p.score}/5</li>)}</ul>
            </details>
          </div>
        </div>
      )}

      <Section title="Daily check-in">
        <div className="space-y-4 rounded-2xl bg-card p-4">
          <label className="flex items-center justify-between text-sm">
            <span className="font-medium">Date</span>
            <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} className="h-10 rounded-xl border border-input bg-transparent px-2" />
          </label>
          {CORE.map((c) => (
            <RatingPicker key={c.key} label={c.label} hint={c.hint} value={form[c.key] ?? null} onChange={(v) => setForm((f) => ({ ...f, [c.key]: v }))} />
          ))}
          {migrated.data ? (
            <>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Sleep (hours, optional)</span>
                <NumInput ariaLabel="Sleep hours" value={form.sleep_hours ?? null} onChange={(v) => setForm((f) => ({ ...f, sleep_hours: v }))} />
              </label>
              <RatingPicker label="Sleep quality (optional)" hint="1 = poor · 5 = excellent" value={form.sleep_quality ?? null} onChange={(v) => setForm((f) => ({ ...f, sleep_quality: v }))} />
              <RatingPicker label="Stress (optional)" hint="1 = calm · 5 = very stressed" value={form.stress ?? null} onChange={(v) => setForm((f) => ({ ...f, stress: v }))} />
              <textarea placeholder="Notes" value={form.notes ?? ""} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} rows={2} className="w-full rounded-xl border border-input bg-transparent p-3 outline-none" />
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Sleep, stress and notes fields unlock once the database migration is applied.</p>
          )}
          {msg && <p role="status" className="text-sm text-muted-foreground">{msg}</p>}
          <button type="button" onClick={save} disabled={saving} className="h-14 w-full rounded-2xl bg-primary text-lg font-semibold text-primary-foreground disabled:opacity-60">
            {existing ? "Update check-in" : "Save check-in"}
          </button>
        </div>
      </Section>

      <Section title="Trends">
        <div className="rounded-2xl bg-card p-3">
          <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1">
            {(["energy", "soreness", "hips", "back", "shoulders", ...(migrated.data ? (["sleep_hours", "sleep_quality", "stress"] as const) : [])] as Array<keyof Form>).map((k) => (
              <button key={k} type="button" onClick={() => setMetric(k)} className={cn("h-8 shrink-0 rounded-full px-3 text-xs font-medium capitalize", metric === k ? "bg-primary text-primary-foreground" : "bg-secondary")}>
                {String(k).replace("_", " ")}
              </button>
            ))}
          </div>
          {trend.filter((t) => t.value != null).length < 2 ? <p className="p-4 text-center text-sm text-muted-foreground">Check in on at least two days to see a trend.</p> : <TrendLine data={trend} />}
        </div>
      </Section>

      <Section title="Last 30 days">
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Sauna" value={mins("Sauna") != null ? fmt(mins("Sauna")) : "—"} unit={mins("Sauna") != null ? "min" : undefined} />
          <Stat label="Steam" value={mins("Steam") != null ? fmt(mins("Steam")) : "—"} unit={mins("Steam") != null ? "min" : undefined} />
          <Stat label="Mobility" value={mins("Mobility") != null ? fmt(mins("Mobility")) : "—"} unit={mins("Mobility") != null ? "min" : undefined} sub={`${mob.length} sessions`} />
        </div>
      </Section>
      <Section title="Sauna & steam sessions">
        {heatActs.length ? <ActivityList items={heatActs.slice(0, 10)} units={prefs.units} tz={tz} /> : <Empty>No sauna or steam sessions in the last 30 days.</Empty>}
      </Section>
      <Section title="Mobility history">
        {mob.length ? <ActivityList items={mob.slice(0, 10)} units={prefs.units} tz={tz} /> : <Empty>No mobility sessions in the last 30 days.</Empty>}
      </Section>
      <p className="mt-6 text-xs text-muted-foreground">Sleep data from Apple Health is not connected; that requires a future native iOS app.</p>
    </div>
  );
}
