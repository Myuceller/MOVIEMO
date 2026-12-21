import { MOBILE_LOGIN_TIMEOUT_MS } from "@moviemo/types";
import type { SupabaseClient } from "@supabase/supabase-js";

export type SocialProvider = "google" | "kakao";
type SocialAuth = Pick<SupabaseClient["auth"], "signInWithOAuth" | "exchangeCodeForSession" | "linkIdentity">;
type MobileLoginOptions = {
  auth: SocialAuth;
  provider: SocialProvider;
  origin: string;
  bridge: { postMessage(message: string): void };
  eventTarget: EventTarget;
  signal: AbortSignal;
  linkUserId?: string;
};

type MobileLoginReply =
  | { status: "success"; code: string }
  | { status: "cancel" | "error" | "unsupported" | "timeout" };
type MobileLoginStatus = MobileLoginReply["status"] | "insecure";

const kakaoProfileScope = "profile_nickname,profile_image";
const mobileLoginEvent = "scenelog-auth-result";
const statePattern = /^[a-f0-9]{32}$/;
const codePattern = /^[A-Za-z0-9_-]{16,256}$/;

export function guestIdForIdentityLink(provider: SocialProvider, guestId?: string) {
  // 게스트를 같은 ID로 승격하려면 인증된 이메일이 필요하다.
  // 이메일을 요청하지 않는 카카오는 별도로 로그인한 뒤 기록 이전을 확인한다.
  return provider === "google" ? guestId : undefined;
}

export async function createSocialLoginRequest(
  auth: SocialAuth, provider: SocialProvider, redirectTo: string, linkUserId?: string,
) {
  const credentials = {
    provider,
    options: {
      redirectTo,
      // Supabase의 기본 카카오 범위에는 비즈 앱에서만 사용할 수 있는 이메일이 포함된다.
      queryParams: provider === "kakao" ? { scope: kakaoProfileScope } : undefined,
      skipBrowserRedirect: true,
    },
  };
  const { data, error } = linkUserId
    ? await auth.linkIdentity(credentials)
    : await auth.signInWithOAuth(credentials);
  if (error) throw error;
  if (!data.url) throw new Error("OAuth redirect URL was missing");
  return data;
}

function readMobileLoginReply(detail: unknown, state: string): MobileLoginReply | null {
  if (!detail || typeof detail !== "object" || !("state" in detail) || detail.state !== state) return null;
  if (!("status" in detail)) return { status: "error" };
  if (detail.status === "cancel" || detail.status === "unsupported" || detail.status === "timeout") {
    return { status: detail.status };
  }
  if (detail.status !== "success" || !("code" in detail)) return { status: "error" };
  if (typeof detail.code !== "string" || !codePattern.test(detail.code)) {
    return { status: "error" };
  }
  return { status: "success", code: detail.code };
}

function openMobileLogin(
  { bridge, eventTarget, signal, provider, linkUserId }: MobileLoginOptions,
  url: string,
  state: string,
): Promise<MobileLoginReply> {
  return new Promise((resolve) => {
    const expiresAtMs = Date.now() + MOBILE_LOGIN_TIMEOUT_MS;
    const timeout = setTimeout(() => finish({ status: "timeout" }), MOBILE_LOGIN_TIMEOUT_MS);

    function finish(reply: MobileLoginReply) {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      eventTarget.removeEventListener(mobileLoginEvent, receiveReply);
      resolve(reply);
    }

    function cancel() {
      finish({ status: "cancel" });
    }

    function receiveReply(event: Event) {
      if (!(event instanceof CustomEvent)) return;
      const reply = readMobileLoginReply(event.detail, state);
      if (!reply) return;
      // 백그라운드에서 타이머가 밀리면 만료된 응답이 먼저 도착할 수 있다.
      finish(Date.now() >= expiresAtMs ? { status: "timeout" } : reply);
    }

    signal.addEventListener("abort", cancel);
    eventTarget.addEventListener(mobileLoginEvent, receiveReply);
    try {
      const linkProvider = linkUserId ? provider : undefined;
      bridge.postMessage(JSON.stringify({ type: "social-login", url, state, linkProvider }));
    } catch {
      finish({ status: "error" });
    }
  });
}

export async function signInWithMobileBrowser(options: MobileLoginOptions): Promise<MobileLoginStatus> {
  const { auth, provider, origin, signal } = options;
  if (signal.aborted) return "cancel";
  // Web Crypto가 없으면 Supabase가 검증 키 자체를 로그인 URL에 넣을 수 있다.
  if (!globalThis.crypto?.subtle) return "insecure";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const state = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const callback = new URL("/auth/callback", origin);
  callback.hash = `app_state=${state}`;

  const { url, flowId } = await createSocialLoginRequest(auth, provider, callback.href, options.linkUserId);
  if (signal.aborted) return "cancel";
  const authorize = new URL(url);
  if (authorize.protocol !== "https:") return "insecure";
  if (!options.linkUserId) {
    if (authorize.searchParams.get("code_challenge_method")?.toLowerCase() !== "s256") return "insecure";
    if (authorize.searchParams.get("redirect_to") !== callback.href) return "error";
  }

  const reply = await openMobileLogin(options, url, state);
  if (signal.aborted) return "cancel";
  if (reply.status !== "success") return reply.status;
  // 브라우저에는 일회용 코드만 맡기고 검증 키와 세션은 WebView에 유지한다.
  const { data, error } = await auth.exchangeCodeForSession(reply.code, flowId ? { flowId } : undefined);
  if (error) throw error;
  if (options.linkUserId && (data.user?.id !== options.linkUserId || data.user.is_anonymous !== false)) return "error";
  return data.session ? "success" : "error";
}

export function mobileLoginReturnHref(url: URL, fragment: URLSearchParams) {
  const state = fragment.get("app_state");
  if (url.pathname !== "/auth/callback" || !state || !statePattern.test(state) || Array.from(fragment).length !== 1) {
    return null;
  }

  const appCallback = new URL("com.myuceller.scenelog://auth/callback");
  appCallback.searchParams.set("state", state);
  const code = url.searchParams.get("code");
  if (Array.from(url.searchParams).length === 1 && code && codePattern.test(code)) {
    appCallback.searchParams.set("code", code);
  } else {
    appCallback.searchParams.set("error", "1");
  }
  return appCallback.href;
}
