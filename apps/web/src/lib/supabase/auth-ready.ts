import type { AuthClient } from "@supabase/supabase-js";
import { getSupabaseSessionStorageKey } from "./config";

type BrowserAuth = InstanceType<typeof AuthClient>;
type AuthListener = (auth: BrowserAuth) => void;

interface BrowserAuthObserver {
  deferGuestAuth: boolean;
  onReady: AuthListener;
  onGuest: () => void;
  onError: (error: unknown) => void;
}

const waitingListeners = new Set<AuthListener>();
let initializedAuth: BrowserAuth | undefined;

// 같은 탭의 로그인 모달이 첫 SIGNED_IN을 발생시키기 전에 구독한다.
export function notifyAuthReady(auth: BrowserAuth) {
  initializedAuth = auth;
  for (const listener of waitingListeners) listener(auth);
  waitingListeners.clear();
}

const callbackParams = ["code", "access_token", "error", "error_description", "error_code"];

function canDeferAuth(storageKey: string) {
  try {
    const url = new URL(window.location.href);
    if (url.hash.includes("=") || callbackParams.some(key => url.searchParams.has(key))) return false;
    return localStorage.getItem(storageKey) === null;
  } catch {
    // 저장소가 차단된 경우에도 SDK가 직접 세션을 확인한다.
    return false;
  }
}

export function observeBrowserAuth({ deferGuestAuth, onReady, onGuest, onError }: BrowserAuthObserver) {
  const controller = new AbortController();
  const { signal } = controller;
  const storageKey = getSupabaseSessionStorageKey(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "");

  function stopWaiting() {
    waitingListeners.delete(attach);
    controller.abort();
  }

  function attach(auth: BrowserAuth) {
    stopWaiting();
    try {
      onReady(auth);
    } catch (error) {
      onError(error);
    }
  }

  async function loadClient() {
    try {
      const { getSupabaseClient } = await import("./client");
      if (!signal.aborted) getSupabaseClient();
    } catch (error) {
      if (!signal.aborted) onError(error);
    }
  }

  if (initializedAuth) {
    attach(initializedAuth);
    return;
  }

  waitingListeners.add(attach);
  if (!deferGuestAuth || !storageKey) {
    void loadClient();
    return stopWaiting;
  }

  // 다른 탭에서 로그인했거나 브라우저가 이전 화면을 복원했을 때 다시 확인한다.
  function checkSession() {
    if (storageKey && !canDeferAuth(storageKey)) void loadClient();
  }
  window.addEventListener("storage", event => {
    if (event.key === storageKey && event.newValue) void loadClient();
  }, { signal });
  window.addEventListener("pageshow", checkSession, { signal });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkSession();
  }, { signal });

  if (canDeferAuth(storageKey)) onGuest();
  else void loadClient();
  return stopWaiting;
}
