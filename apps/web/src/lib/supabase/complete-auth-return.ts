import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { needsSignupConsent, type SignupConsent } from "@/lib/signup-policy";
import { takeSocialSignupConsent } from "./signup-intent";
import { loginHref, safeAuthReturnPath } from "./auth-return-path";
import { mobileLoginReturnHref } from "./social-login";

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

export async function completeAuthReturn(
  url: URL,
  resetPassword: boolean,
  exchangeCode: ExchangeCode,
): Promise<AuthReturnResult> {
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (!resetPassword && fragment.has("app_state")) {
    const href = mobileLoginReturnHref(url, fragment);
    if (!href) return { status: "failed", message: invalidLinkMessage, retryHref: "/login" };
    return { status: "return-to-app", href };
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
