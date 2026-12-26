import { isRunningInExpoGo } from "expo";
import { getRandomValues } from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { AppState, Platform } from "react-native";
import { startLoginAttempt, type LoginRequest, type LoginResult } from "../social-login";
import type { Account } from "./account";

export function createAuthState() {
  const bytes = getRandomValues(new Uint8Array(16));
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

export function authorize(account: Account, request: LoginRequest, signal: AbortSignal): Promise<LoginResult> {
  return new Promise(resolve => {
    const attempt = startLoginAttempt(request, {
      origin: account.origin,
      supabaseUrl: account.project,
      openBrowser: isRunningInExpoGo() ? null : WebBrowser.openAuthSessionAsync,
      dismissBrowser: Platform.OS === "ios" ? WebBrowser.dismissAuthSession : undefined,
      onResult: finish,
    });
    const foreground = AppState.addEventListener("change", state => {
      if (state === "active") attempt.checkExpiration();
    });
    function finish(reply: LoginResult) {
      foreground.remove();
      signal.removeEventListener("abort", cancel);
      resolve(reply);
    }
    function cancel() {
      attempt.cancel();
      finish({ state: request.state, status: "cancel" });
    }
    if (signal.aborted) cancel();
    else signal.addEventListener("abort", cancel);
  });
}
