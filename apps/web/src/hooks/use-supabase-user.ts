"use client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getSceneLogBridge } from "@/lib/native-webview";
import { getSupabaseClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/supabase/auth-errors";
import { getGuestSessionManager } from "@/lib/supabase/mobile-account";

type UserState = { user: User | null; loading: boolean; error: string | null };

export function useSupabaseUser({ startMobileGuest = false } = {}) {
  const [session, setSession] = useState<UserState>({ user: null, loading: true, error: null });
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    let receivedInitialSession = false;
    let currentUser: User | null = null;
    let generation = 0;

    function update(user: User | null, error: string | null = null) {
      currentUser = user;
      if (active) setSession({ user, loading: false, error });
    }

    function restoreMobileAccount() {
      if (!startMobileGuest || !receivedInitialSession || !getSceneLogBridge()) return false;
      if (scheduled !== undefined) clearTimeout(scheduled);
      const attempt = ++generation;
      // Supabase가 인증 이벤트 잠금을 해제한 다음 저장된 세션과 미완료 연동을 확인한다.
      scheduled = setTimeout(async () => {
        if (!active || attempt !== generation) return;
        try {
          const restored = await getGuestSessionManager().open();
          if (attempt === generation) update(restored?.user ?? null);
        } catch (error) {
          if (attempt === generation) update(currentUser, authMessage(error));
        }
      }, 0);
      return true;
    }

    try {
      window.addEventListener("scenelog-bridge-ready", restoreMobileAccount);
      const { data } = getSupabaseClient().auth.onAuthStateChange((event, current) => {
        if (!active) return;
        currentUser = current?.user ?? null;
        if (event === "INITIAL_SESSION" || event === "SIGNED_OUT") {
          receivedInitialSession = true;
          if (restoreMobileAccount()) {
            if (event === "SIGNED_OUT") setSession({ user: null, loading: true, error: null });
            return;
          }
        }
        if (event === "SIGNED_IN" && !currentUser?.is_anonymous) generation++;
        update(currentUser);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch (error) {
      queueMicrotask(() => update(null, authMessage(error)));
    }
    return () => {
      active = false;
      clearTimeout(scheduled);
      window.removeEventListener("scenelog-bridge-ready", restoreMobileAccount);
      unsubscribe?.();
    };
  }, [startMobileGuest]);
  return session;
}
