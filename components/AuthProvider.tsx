"use client";

import type { User } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getProfile } from "@/lib/materials";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Profile } from "@/lib/types";

type AuthState =
  | { status: "loading"; user: null; profile: null }
  | { status: "signedOut"; user: null; profile: null }
  | { status: "signedIn"; user: User; profile: Profile | null };

interface AuthContextValue {
  auth: AuthState;
  /** Re-fetch the profile row, e.g. after editing it. */
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const LOADING: AuthState = { status: "loading", user: null, profile: null };
const SIGNED_OUT: AuthState = { status: "signedOut", user: null, profile: null };

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<AuthState>(isSupabaseConfigured ? LOADING : SIGNED_OUT);

  const loadUser = useCallback(async (user: User | null) => {
    if (!user) {
      setAuth(SIGNED_OUT);
      return;
    }
    let profile: Profile | null = null;
    try {
      profile = await getProfile(createClient(), user.id);
    } catch (err) {
      console.warn("Could not load profile:", err);
    }
    setAuth({ status: "signedIn", user, profile });
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = createClient();
    let active = true;

    supabase.auth.getUser().then(({ data }) => {
      if (active) loadUser(data.user);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") return;
      // Defer: calling Supabase from inside this callback can deadlock the auth lock.
      setTimeout(() => {
        if (active) loadUser(session?.user ?? null);
      }, 0);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadUser]);

  const refreshProfile = useCallback(async () => {
    if (auth.status === "signedIn") await loadUser(auth.user);
  }, [auth, loadUser]);

  return <AuthContext value={{ auth, refreshProfile }}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** Best display name: profile, then auth metadata, then email. */
export function displayName(auth: AuthState): string {
  if (auth.status !== "signedIn") return "";
  const meta = auth.user.user_metadata as { full_name?: string; name?: string };
  return auth.profile?.fullName || meta.full_name || meta.name || auth.user.email || "Account";
}
