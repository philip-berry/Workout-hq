"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Download, KeyRound, Upload } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { Empty, Section } from "@/components/common/ui-bits";
import { DurationInput } from "@/components/workouts/num-input";
import { useAuth, useUser } from "@/components/providers";
import { hasFoundationMigration } from "@/lib/data/queries";
import { getSupabase } from "@/lib/supabase/client";
import { API_SCOPES, generateToken, sha256Hex } from "@/lib/api/tokens";
import type { Prefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { ConnectedApps } from "@/components/settings/connected-apps";

function Seg<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-xl bg-secondary p-1">
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} className={cn("h-9 flex-1 rounded-lg px-3 text-sm font-medium", value === v ? "bg-background shadow" : "text-muted-foreground")}>{l}</button>
      ))}
    </div>
  );
}

export default function SettingsPage() {
  const { user, prefs } = useUser();
  const { savePrefs } = useAuth();
  const [err, setErr] = useState<string | null>(null);
  const migrated = useQuery({ queryKey: ["migrated"], queryFn: hasFoundationMigration, staleTime: Infinity });
  const save = (p: Partial<Prefs>) => savePrefs(p).catch((e) => setErr((e as Error).message));
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [prefs.timezone];

  return (
    <div>
      <PageHeader title="Settings" />
      {err && <p className="mb-3 text-sm text-destructive">{err}</p>}
      <Section title="Units" className="mt-0">
        <div className="space-y-3 rounded-2xl bg-card p-4">
          <Row label="Weight"><Seg value={prefs.units.weight} options={[["lb", "lb"], ["kg", "kg"]]} onChange={(v) => save({ units: { ...prefs.units, weight: v } })} /></Row>
          <Row label="Distance"><Seg value={prefs.units.distance} options={[["mi", "mi"], ["km", "km"]]} onChange={(v) => save({ units: { ...prefs.units, distance: v } })} /></Row>
          <Row label="Swimming"><Seg value={prefs.units.swim} options={[["yd", "yd"], ["m", "m"]]} onChange={(v) => save({ units: { ...prefs.units, swim: v } })} /></Row>
          <Row label="Temperature"><Seg value={prefs.units.temperature} options={[["F", "°F"], ["C", "°C"]]} onChange={(v) => save({ units: { ...prefs.units, temperature: v } })} /></Row>
          <p className="text-xs text-muted-foreground">Data is stored in kg, meters and °C, and converted for display.</p>
        </div>
      </Section>
      <Section title="Preferences">
        <div className="space-y-3 rounded-2xl bg-card p-4">
          <Row label="Theme"><Seg value={prefs.theme} options={[["dark", "Dark"], ["light", "Light"]]} onChange={(v) => save({ theme: v })} /></Row>
          <Row label="Timezone">
            <select value={prefs.timezone} onChange={(e) => save({ timezone: e.target.value })} className="h-10 w-full rounded-xl border border-input bg-transparent px-2">
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </Row>
          <Row label="Default rest">
            <DurationInput ariaLabel="Default rest" value={prefs.restDefaultS} onChange={(v) => v != null && save({ restDefaultS: v })} />
          </Row>
        </div>
      </Section>

      <Section title="Data">
        <div className="grid gap-2">
          <Link href="/settings/import" className="flex h-14 items-center gap-3 rounded-2xl bg-card px-4 font-medium"><Upload className="size-5" /> Import workout history (CSV)<ChevronRight className="ml-auto size-4 text-muted-foreground" /></Link>
          <ExportButton userId={user.id} />
        </div>
      </Section>

      <Section title="Connected apps">
        <ConnectedApps />
      </Section>

      <Section title="External AI access">
        {migrated.data === false ? <Empty>API credentials become available once the database migration is applied.</Empty> : <ApiCredentials userId={user.id} />}
      </Section>

      <Section title="Install on iPhone">
        <ol className="list-decimal space-y-1 rounded-2xl bg-card p-4 pl-8 text-sm">
          <li>Open this site in Safari.</li>
          <li>Tap the Share button, then <b>Add to Home Screen</b>.</li>
          <li>Launch Workout HQ from the new icon. It opens full-screen.</li>
        </ol>
      </Section>

      <Section title="Account">
        <div className="space-y-2 rounded-2xl bg-card p-4 text-sm">
          <p>Signed in as <b>{user.email}</b></p>
          <p className="text-muted-foreground">Database migration: {migrated.isLoading ? "checking…" : migrated.data ? "applied" : "not applied (core logging works; templates, plans, API keys and extended check-ins are disabled)"}</p>
          <p className="text-muted-foreground">To delete your account and all data, export first, then contact the owner/administrator. Self-service deletion is not yet enabled, to protect production data.</p>
        </div>
      </Section>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] items-center gap-3">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </div>
  );
}

function ExportButton({ userId }: { userId: string }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const db = getSupabase();
      const out: Record<string, unknown[]> = {};
      for (const t of ["activities", "activity_sets", "recovery_checkins", "workout_sessions", "workout_templates", "planned_workouts", "import_batches"]) {
        const rows: unknown[] = [];
        for (let off = 0; ; off += 1000) {
          const r = await db.from(t).select("*").eq("user_id", userId).order("id").range(off, off + 999);
          if (r.error) break; // table may not exist yet
          rows.push(...r.data);
          if (r.data.length < 1000) break;
        }
        out[t] = rows;
      }
      const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), ...out }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `workout-hq-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" onClick={run} disabled={busy} className="flex h-14 items-center gap-3 rounded-2xl bg-card px-4 text-left font-medium disabled:opacity-60">
      <Download className="size-5" /> {busy ? "Preparing export…" : "Export all my data (JSON)"}
    </button>
  );
}

interface Cred { id: string; name: string; token_prefix: string; scopes: string[]; created_at: string; last_used_at: string | null; revoked_at: string | null }

function ApiCredentials({ userId }: { userId: string }) {
  const creds = useQuery({
    queryKey: ["api-credentials"],
    queryFn: async () => {
      const r = await getSupabase().from("api_credentials").select("id,name,token_prefix,scopes,created_at,last_used_at,revoked_at").order("created_at", { ascending: false });
      if (r.error) throw new Error(r.error.message);
      return r.data as Cred[];
    },
  });
  const [name, setName] = useState("ChatGPT");
  const [scopes, setScopes] = useState<string[]>(["activities:read", "analytics:read", "recovery:read", "plans:read", "plans:write"]);
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function create() {
    setErr(null);
    const t = generateToken();
    const r = await getSupabase().from("api_credentials").insert({ user_id: userId, name: name.trim() || "API key", token_prefix: t.slice(0, 10), token_hash: await sha256Hex(t), scopes });
    if (r.error) return setErr(r.error.message);
    setToken(t);
    void creds.refetch();
  }
  async function revoke(id: string) {
    if (!confirm("Revoke this credential? Clients using it stop working immediately.")) return;
    const r = await getSupabase().from("api_credentials").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (r.error) setErr(r.error.message);
    void creds.refetch();
  }

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-2xl bg-card p-4">
        <p className="text-sm text-muted-foreground">Create a scoped key for an authorized assistant. It is shown once; only a hash is stored. See docs/integration.md.</p>
        <input value={name} onChange={(e) => setName(e.target.value)} className="h-11 w-full rounded-xl border border-input bg-transparent px-3" aria-label="Credential name" />
        <div className="flex flex-wrap gap-1.5">
          {API_SCOPES.map((s) => (
            <button key={s} type="button" onClick={() => setScopes((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))} className={cn("h-8 rounded-full px-3 text-xs font-medium", scopes.includes(s) ? "bg-primary text-primary-foreground" : "bg-secondary")}>{s}</button>
          ))}
        </div>
        <button type="button" onClick={create} disabled={!scopes.length} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-40"><KeyRound className="size-4" /> Create credential</button>
        {token && (
          <div className="rounded-xl bg-amber-500/15 p-3 text-sm">
            <p className="font-semibold">Copy this key now — it will not be shown again.</p>
            <code className="mt-1 block break-all font-mono text-xs">{token}</code>
            <button type="button" onClick={() => navigator.clipboard.writeText(token)} className="mt-2 h-9 rounded-lg bg-background/40 px-3 text-xs font-semibold">Copy</button>
          </div>
        )}
        {err && <p className="text-sm text-destructive">{err}</p>}
      </div>
      {(creds.data ?? []).map((c) => (
        <div key={c.id} className={cn("rounded-2xl bg-card p-3 text-sm", c.revoked_at && "opacity-50")}>
          <div className="flex items-center justify-between">
            <span className="font-medium">{c.name} <code className="text-xs text-muted-foreground">{c.token_prefix}…</code></span>
            {c.revoked_at ? <span className="text-xs">revoked</span> : <button type="button" onClick={() => revoke(c.id)} className="text-xs text-destructive">Revoke</button>}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{c.scopes.join(", ")}</p>
          <p className="text-xs text-muted-foreground">Last used: {c.last_used_at ? new Date(c.last_used_at).toLocaleString() : "never"}</p>
        </div>
      ))}
    </div>
  );
}
