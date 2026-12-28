import type { Session, User } from "@supabase/supabase-js";
import type { Account } from "./account";

type AppleCredentials = Pick<typeof import("expo-apple-authentication"),
  "AppleAuthenticationCredentialState" | "getCredentialStateAsync">;

export function getAppleUserId(user: User): string | undefined {
  if (!user.id || user.is_anonymous) return;
  const identities = user.identities?.filter(identity => identity.provider === "apple");
  if (identities?.length !== 1) return;
  const [identity] = identities;
  if (identity.user_id !== user.id || typeof identity.id !== "string" || !identity.id.trim()) return;
  return identity.id;
}

function getAppleOnlyUserId(user: User) {
  // provider는 최초 가입 경로라서 여러 로그인 수단이 연결된 세션을 구분할 수 없다.
  if (user.identities?.length !== 1) return;
  const { provider, providers } = user.app_metadata;
  if (provider && provider !== "apple") return;
  if (providers?.some(value => value !== "apple")) return;
  return getAppleUserId(user);
}

export function watchAppleCredential(
  auth: Pick<Account["auth"], "getSession" | "signOut">,
  session: Session,
  apple: AppleCredentials,
) {
  const appleUserId = getAppleOnlyUserId(session.user);
  if (!appleUserId) return;
  const { REVOKED, NOT_FOUND } = apple.AppleAuthenticationCredentialState;
  let latestCheck: number | null = 0;

  const check = async () => {
    if (latestCheck === null) return;
    const checkId = ++latestCheck;
    try {
      const state = await apple.getCredentialStateAsync(appleUserId);
      if (checkId !== latestCheck || (state !== REVOKED && state !== NOT_FOUND)) return;
      const { data, error } = await auth.getSession();
      if (error || checkId !== latestCheck) return;
      const current = data.session;
      if (!current || current.access_token !== session.access_token || current.user.id !== session.user.id) return;
      if (getAppleOnlyUserId(current.user) !== appleUserId) return;
      await auth.signOut({ scope: "local" });
    } catch {
      // 조회 또는 로그아웃에 실패하면 다음 앱 활성화 때 다시 확인한다.
    }
  };

  function stop() {
    latestCheck = null;
  }

  return { check, stop };
}
