import type { User } from "@supabase/supabase-js";
import { isCurrentSignupConsent, type SignupConsent } from "@/lib/signup-policy";

// 이메일 가입·인증번호 확인을 직접 실행한 탭의 SIGNED_IN에만 이어 준다.
let pendingEmail: { email: string; consent: SignupConsent } | null = null;

export async function withEmailSignupConsent<T>(
  email: string,
  consent: SignupConsent | undefined,
  authenticate: () => Promise<T>,
) {
  if (!consent) return authenticate();
  const intent = { email: email.trim().toLowerCase(), consent };
  pendingEmail = intent;
  try {
    return await authenticate();
  } finally {
    if (pendingEmail === intent) pendingEmail = null;
  }
}

export function takeEmailSignupConsent(user: User) {
  if (!pendingEmail || user.email?.trim().toLowerCase() !== pendingEmail.email) return;
  const { consent } = pendingEmail;
  pendingEmail = null;
  return consent;
}

// 소셜 인증 왕복 중에는 같은 탭에 한 번만 쓸 수 있는 요청 번호와 선택값만 보관한다.
const socialIntentKey = "moviemo.signup.pending";
const maxWaitMs = 15 * 60 * 1000;

export function prepareSocialCallback(callback: string, consent?: SignupConsent) {
  if (!consent) return callback;
  try {
    const id = crypto.randomUUID();
    const url = new URL(callback);
    const fragment = new URLSearchParams(url.hash.slice(1));
    fragment.set("signup", id);
    url.hash = fragment.toString();
    sessionStorage.setItem(socialIntentKey, JSON.stringify({ id, consent, expiresAt: Date.now() + maxWaitMs }));
    return url.href;
  } catch {
    // 저장소가 막힌 환경에서는 인증 후 가입 화면에서 다시 확인한다.
    return callback;
  }
}

export function takeSocialSignupConsent(id: string | null): SignupConsent | undefined {
  if (!id) return;
  try {
    const raw = sessionStorage.getItem(socialIntentKey);
    if (!raw) return;
    const pending = JSON.parse(raw);
    if (pending.id !== id) return;
    sessionStorage.removeItem(socialIntentKey);
    if (pending.expiresAt > Date.now() && isCurrentSignupConsent(pending.consent)) return pending.consent;
  } catch {
    return;
  }
}
