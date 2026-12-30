"use client";
import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { needsSignupConsent, type SignupConsent } from "@/lib/signup-policy";
import { takeEmailSignupConsent } from "@/lib/supabase/signup-intent";
import { cancelLoginRequest } from "@/lib/login-action";
import { observeBrowserAuth } from "@/lib/supabase/auth-ready";
import { authMessage } from "@/lib/supabase/auth-errors";

interface SessionState {
  user: User | null;
  loading: boolean;
  error: string | null;
  pendingSignup?: { session: Session; consent?: SignupConsent };
}

export function useSupabaseUser({ deferGuestAuth = false, enabled = true } = {}) {
  const [session, setSession] = useState<SessionState>({ user: null, loading: true, error: null });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    function finishWithoutUser(error: string | null) {
      queueMicrotask(() => {
        if (active) setSession({ user: null, loading: false, error });
      });
    }
    const stopWaiting = observeBrowserAuth({
      deferGuestAuth,
      onGuest: () => finishWithoutUser(null),
      onError: error => finishWithoutUser(authMessage(error)),
      onReady(auth) {
        const { data } = auth.onAuthStateChange((event, current) => {
          if (!active) return;
          if (event === "SIGNED_OUT") cancelLoginRequest();
          if (current && needsSignupConsent(current.user)) {
            const consent = event === "SIGNED_IN" ? takeEmailSignupConsent(current.user) : undefined;
            setSession({ user: null, loading: false, error: null, pendingSignup: { session: current, consent } });
            return;
          }
          setSession({ user: current?.user ?? null, loading: false, error: null });
        });
        unsubscribe = () => data.subscription.unsubscribe();
      },
    });
    return () => {
      active = false;
      stopWaiting?.();
      unsubscribe?.();
    };
  }, [deferGuestAuth, enabled]);
  return session;
}
