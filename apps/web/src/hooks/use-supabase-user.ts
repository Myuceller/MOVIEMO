"use client";
import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { needsSignupConsent, type SignupConsent } from "@/lib/signup-policy";
import { takeEmailSignupConsent } from "@/lib/supabase/signup-intent";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";

interface SessionState {
  user: User | null;
  loading: boolean;
  error: string | null;
  pendingSignup?: { session: Session; consent?: SignupConsent };
}

export function useSupabaseUser() {
  const [session, setSession] = useState<SessionState>({ user: null, loading: true, error: null });
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    try {
      const { data } = getSupabaseClient().auth.onAuthStateChange((event, current) => {
        if (!active) return;
        if (current && needsSignupConsent(current.user)) {
          const consent = event === "SIGNED_IN" ? takeEmailSignupConsent(current.user) : undefined;
          setSession({ user: null, loading: false, error: null, pendingSignup: { session: current, consent } });
          return;
        }
        setSession({ user: current?.user ?? null, loading: false, error: null });
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch (error) {
      queueMicrotask(() => { if (active) setSession({ user: null, loading: false, error: authMessage(error) }); });
    }
    return () => { active = false; unsubscribe?.(); };
  }, []);
  return session;
}
