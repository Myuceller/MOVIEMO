"use client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import posthog from "posthog-js";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";

// Several components mount this hook, so identify/reset are guarded to run once per identity change.
function syncPostHogIdentity(event: string, user: User | null) {
  if (!posthog.__loaded) return;
  if (user) {
    if (posthog.get_distinct_id() === user.id) return;
    // Switching directly between accounts starts clean before identifying
    if (posthog.get_property("$user_state") === "identified") posthog.reset();
    const name = user.user_metadata?.full_name ?? user.user_metadata?.name;
    posthog.identify(user.id, { ...(user.email ? { email: user.email } : {}), ...(name ? { name } : {}) });
  } else if (event === "SIGNED_OUT" && posthog.get_property("$user_state") === "identified") {
    posthog.reset();
  }
}

export function useSupabaseUser() {
  const [session, setSession] = useState<{ user: User | null; loading: boolean; error: string | null }>({ user: null, loading: true, error: null });
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    try {
      const { data } = getSupabaseClient().auth.onAuthStateChange((event, current) => {
        try { syncPostHogIdentity(event, current?.user ?? null); } catch { /* analytics must never break auth */ }
        if (active) setSession({ user: current?.user ?? null, loading: false, error: null });
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch (error) {
      queueMicrotask(() => { if (active) setSession({ user: null, loading: false, error: authMessage(error) }); });
    }
    return () => { active = false; unsubscribe?.(); };
  }, []);
  return session;
}
