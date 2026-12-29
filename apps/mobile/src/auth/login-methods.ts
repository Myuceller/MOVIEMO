import { defineMessage, getTranslator } from "@moviemo/i18n";
import type { User } from "@supabase/supabase-js";
import { authFailure } from "./config";

const labels = { apple: "Apple", google: "Google", kakao: defineMessage("카카오"), email: defineMessage("이메일") };

export function loginMethods(
  user: Pick<User, "identities" | "app_metadata" | "email" | "is_anonymous">,
  t = getTranslator("ko"),
) {
  if (user.is_anonymous) return { names: [], recoveryEmail: undefined };
  const { provider, providers } = user.app_metadata;
  const connected = user.identities?.length
    ? user.identities.map(identity => identity.provider)
    : Array.isArray(providers) ? providers : [provider];
  return {
    names: Object.entries(labels).filter(([key]) => connected.includes(key)).map(([, label]) => t(label)),
    recoveryEmail: connected.includes("email") ? user.email : undefined,
  };
}

// 인증 링크를 연 계정과 비밀번호를 실제로 변경하는 계정이 같아야 한다.
export function requirePasswordAccount(user: Pick<User, "id" | "is_anonymous"> | undefined, expectedUserId: string) {
  if (!user || user.id !== expectedUserId || user.is_anonymous) throw authFailure("account_changed");
}
