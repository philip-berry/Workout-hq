"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSupabase } from "@/lib/supabase/client";

type Mode = "signin" | "signup" | "forgot";

function safeNext(): string {
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/today";
}

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const db = getSupabase();
    const origin = window.location.origin;
    try {
      if (mode === "signin") {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        // Full reload so the proxy re-reads session cookies.
        window.location.assign(safeNext());
        return;
      }
      if (mode === "signup") {
        const { data, error } = await db.auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/auth/confirm` } });
        if (error) throw error;
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload picks up session cookies
        if (data.session) window.location.assign("/today");
        else setMsg({ kind: "info", text: "Account created. Check your email to confirm." });
      } else {
        const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm?next=/reset-password` });
        if (error) throw error;
        setMsg({ kind: "info", text: "If that email has an account, a reset link is on its way." });
      }
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof Error ? err.message : "Something went wrong" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-12" />
      </div>
      {mode !== "forgot" && (
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12"
          />
        </div>
      )}
      {msg && (
        <p role="status" className={msg.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {msg.text}
        </p>
      )}
      <Button type="submit" disabled={busy} className="h-12 w-full text-base">
        {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
      </Button>
      <div className="flex justify-between text-sm text-muted-foreground">
        {mode !== "signin" ? (
          <button type="button" onClick={() => setMode("signin")} className="underline-offset-4 hover:underline">Back to sign in</button>
        ) : (
          <button type="button" onClick={() => setMode("forgot")} className="underline-offset-4 hover:underline">Forgot password?</button>
        )}
        {mode === "signin" && (
          <button type="button" onClick={() => setMode("signup")} className="underline-offset-4 hover:underline">Create account</button>
        )}
      </div>
    </form>
  );
}
