import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import type { CustomerProfile, Profile, ProviderProfile, Role } from "@/lib/types";

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  customer: CustomerProfile | null;
  provider: ProviderProfile | null;
  loading: boolean;
  recovery: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState(false);

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null); setCustomer(null); setProvider(null);
      return;
    }
    const { data: p, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    if (error || !p) {
      setProfile(null);
      return;
    }
    if (p.account_status === "deactivated") {
      toast.error("This account has been deactivated. Contact Boafo support.");
      await supabase.auth.signOut();
      setProfile(null);
      return;
    }
    setProfile(p as Profile);
    if (p.role === "customer") {
      const { data } = await supabase.from("customer_profiles").select("*").eq("user_id", userId).maybeSingle();
      setCustomer(data as CustomerProfile | null);
      setProvider(null);
    } else if (p.role === "provider") {
      const { data } = await supabase.from("provider_profiles").select("*").eq("user_id", userId).maybeSingle();
      setProvider(data as ProviderProfile | null);
      setCustomer(null);
    } else {
      setCustomer(null); setProvider(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") setRecovery(false);
      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "SIGNED_OUT") {
        // defer to avoid running queries inside the auth callback
        setTimeout(() => { loadProfile(s?.user.id).finally(() => setLoading(false)); }, 0);
      }
    });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, [loadProfile]);

  // Keep account status / provider status fresh (admin may suspend or approve while user is online)
  useEffect(() => {
    const uid = session?.user.id;
    if (!uid) return;
    const ch = supabase
      .channel(`self-${uid}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${uid}` }, () => loadProfile(uid))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "provider_profiles", filter: `user_id=eq.${uid}` }, () => loadProfile(uid))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [session?.user.id, loadProfile]);

  const value = useMemo<AuthState>(() => ({
    session, profile, customer, provider, loading, recovery,
    refresh: () => loadProfile(session?.user.id),
    signOut: async () => { await supabase.auth.signOut(); },
  }), [session, profile, customer, provider, loading, recovery, loadProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function homeFor(role: Role | undefined): string {
  if (role === "admin") return "/admin";
  if (role === "provider") return "/pro";
  return "/app";
}
