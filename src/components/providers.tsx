"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { prefsFromMetadata, type Prefs } from "@/lib/prefs";
import { clearLocalUserData } from "@/lib/workout/store";

interface AuthState {
  user: User | null;
  loading: boolean;
  prefs: Prefs;
  savePrefs: (p: Partial<Prefs>) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<AuthState | null>(null);

export function useAuth() {
  const v = useContext(AuthCtx);
  if (!v) throw new Error("useAuth outside provider");
  return v;
}

/** For pages under the authenticated layout. */
export function useUser(): { user: User; prefs: Prefs } {
  const { user, prefs } = useAuth();
  if (!user) throw new Error("Not signed in");
  return { user, prefs };
}

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 } },
      }),
  );
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const db = getSupabase();
    db.auth.getUser().then(({ data }) => {
      setUser(data.user);
      setLoading(false);
    });
    const { data: sub } = db.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === "SIGNED_OUT") {
        clearLocalUserData();
        qc.clear();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [qc]);

  const prefs = useMemo(() => prefsFromMetadata(user?.user_metadata), [user]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", prefs.theme === "dark");
    document.documentElement.style.colorScheme = prefs.theme;
  }, [prefs.theme]);

  const value: AuthState = {
    user,
    loading,
    prefs,
    async savePrefs(p) {
      const next = { ...prefs, ...p, units: { ...prefs.units, ...(p.units ?? {}) } };
      const { data, error } = await getSupabase().auth.updateUser({ data: { whq_prefs: next } });
      if (error) throw error;
      setUser(data.user);
    },
    async signOut() {
      clearLocalUserData();
      qc.clear();
      await getSupabase().auth.signOut();
      // Full reload on auth change so the proxy re-reads session cookies and in-memory state is dropped.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/login";
    },
  };

  return (
    <QueryClientProvider client={qc}>
      <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
    </QueryClientProvider>
  );
}
