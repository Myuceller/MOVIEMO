import type { Session } from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import { isDevice } from "expo-device";
import { useEffect } from "react";
import { AppState } from "react-native";
import type { Account } from "./account";
import { watchAppleCredential } from "./apple-credential-state";
import { isAppleSignInEnabled } from "./apple-native";

export function useAppleCredential(account: Account | null, session: Session | null) {
  useEffect(() => {
    if (!isAppleSignInEnabled() || !isDevice || !account || !session) return;
    const watcher = watchAppleCredential(account.auth, session, AppleAuthentication);
    if (!watcher) return;

    let active = true;
    let disconnect: (() => void) | undefined;
    void AppleAuthentication.isAvailableAsync().catch(() => false).then(available => {
      if (!active || !available) return;
      const revoked = AppleAuthentication.addRevokeListener(watcher.check);
      const foreground = AppState.addEventListener("change", state => {
        if (state === "active") void watcher.check();
      });
      disconnect = () => {
        revoked.remove();
        foreground.remove();
      };
      void watcher.check();
    });

    return () => {
      active = false;
      watcher.stop();
      disconnect?.();
    };
  }, [account, session]);
}
