import { MOBILE_AUTH_CALLBACK, MOBILE_AUTH_STATE_PARAM } from "@moviemo/types";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { needsSignupConsent, type SignupConsent } from "@/lib/signup-policy";
import { takeSocialSignupConsent } from "./signup-intent";
import { loginHref, safeAuthReturnPath } from "./auth-return-path";

type ExchangeCode = SupabaseClient["auth"]["exchangeCodeForSession"];
type AuthReturnResult =
  | { status: "return-to-app"; href: string }
  | { status: "signed-in"; destination: string }
  | { status: "signup"; destination: string; session: Session; consent?: SignupConsent }
  | { status: "reset-ready" }
  | { status: "failed"; message: string; retryHref: string };

const invalidLinkMessage = "인증 링크를 확인할 수 없어요. 요청했던 브라우저에서 열거나 다시 요청해 주세요.";
const expiredLinkMessage = "인증 링크가 만료됐거나 이미 사용됐어요. 새 링크를 요청해 주세요.";
const cancelledSignInMessage = "로그인을 취소했어요. 로그인 화면에서 다시 시도할 수 있어요.";
const expiredLinkCodes = new Set(["otp_expired", "flow_state_expired"]);

// PKCE 인증 코드는 요청을 시작한 앱에서만 교환한다. 임의의 복귀 주소나 토큰은 전달하지 않는다.
function mobileLoginReturn(url: URL, fragment: URLSearchParams): AuthReturnResult {
  // 구버전은 app_state만 보낸다. 요청에서 주소를 받지 않고 각 앱의 고정 스킴만 사용한다.
  const isLegacyApp = fragment.has("app_state");
  const state = fragment.get(isLegacyApp ? "app_state" : MOBILE_AUTH_STATE_PARAM);
  if (url.pathname !== "/auth/callback" || fragment.size !== 1 || !state || !/^[a-f0-9]{32}$/.test(state)) {
    return { status: "failed", message: invalidLinkMessage, retryHref: "/login" };
  }
  const callback = new URL(isLegacyApp ? "com.myuceller.scenelog://auth/callback" : MOBILE_AUTH_CALLBACK);
  callback.searchParams.set("state", state);
  const code = url.searchParams.get("code");
  if (url.searchParams.size === 1 && code && /^[A-Za-z0-9_-]{16,256}$/.test(code)) {
    callback.searchParams.set("code", code);
  } else {
    callback.searchParams.set("error", "1");
  }
  return { status: "return-to-app", href: callback.href };
}

export async function completeAuthReturn(
  url: URL,
  resetPassword: boolean,
  exchangeCode: ExchangeCode,
): Promise<AuthReturnResult> {
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (!resetPassword && (fragment.has(MOBILE_AUTH_STATE_PARAM) || fragment.has("app_state"))) {
    return mobileLoginReturn(url, fragment);
  }
  const destination = safeAuthReturnPath(resetPassword ? null : fragment.get("next"));
  const retryHref = loginHref(destination);
  const consent = resetPassword ? undefined : takeSocialSignupConsent(fragment.get("signup"));
  const providerError = url.searchParams.get("error") ?? fragment.get("error");
  const providerErrorCode = url.searchParams.get("error_code") ?? fragment.get("error_code");
  if (expiredLinkCodes.has(providerErrorCode ?? providerError ?? "")) {
    return { status: "failed", message: expiredLinkMessage, retryHref };
  }
  if (providerError === "access_denied" || providerErrorCode === "access_denied") {
    return { status: "failed", message: cancelledSignInMessage, retryHref };
  }

  const code = url.searchParams.get("code");
  if (providerError || providerErrorCode || !code) {
    return { status: "failed", message: invalidLinkMessage, retryHref };
  }

  try {
    const { data, error } = await exchangeCode(code);
    if (error || !data.session) {
      const message = expiredLinkCodes.has(error?.code ?? "") ? expiredLinkMessage : invalidLinkMessage;
      return { status: "failed", message, retryHref };
    }
    if (resetPassword) {
      // Auth JS includes redirectType for PKCE responses, including recovery.
      if (!("redirectType" in data) || data.redirectType !== "recovery") {
        return { status: "failed", message: invalidLinkMessage, retryHref };
      }
      return { status: "reset-ready" };
    }
    if (needsSignupConsent(data.session.user)) {
      return { status: "signup", session: data.session, destination, consent };
    }
    return { status: "signed-in", destination };
  } catch {
    return { status: "failed", message: invalidLinkMessage, retryHref };
  }
}
