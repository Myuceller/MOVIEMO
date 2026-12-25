import type { Session } from "@supabase/supabase-js";
import { deleteAccountAndSignOut, type AccountDeletionResult } from "@moviemo/api-client/account-deletion";
import type { Account } from "./account";
import { authFailure } from "./config";

export interface WithdrawalTarget {
  account: Account;
  member: Session;
  installed: boolean;
}

export function requireMatchingMember(member: Session | null, expectedUserId: string) {
  if (!member || !expectedUserId || member.user.is_anonymous || member.user.id !== expectedUserId) {
    throw authFailure("account_changed");
  }
  return member;
}

export async function withdrawMember(
  { account, member, installed }: WithdrawalTarget,
  confirmation: string,
  reauthenticated?: Session,
  request: typeof fetch = fetch,
): Promise<AccountDeletionResult> {
  const expectedUserId = member.user.id;
  if (!expectedUserId || member.user.is_anonymous || reauthenticated?.user.is_anonymous ||
    (reauthenticated && reauthenticated.user.id !== expectedUserId)) {
    return { status: "account_changed" };
  }
  // 가입을 마치기 전에는 탈퇴 대상이 메모리에만 있다. 이때 기기에 설치된 게스트는 로그아웃하지 않는다.
  const auth = {
    async getSession() {
      if (installed) {
        const current = await account.auth.getSession();
        if (current.error || current.data.session?.user.id !== expectedUserId) return current;
        if (current.data.session.user.is_anonymous) return { data: { session: null }, error: null };
        if (!reauthenticated) return current;
      }
      return { data: { session: reauthenticated ?? member }, error: null };
    },
    async signOut() {
      return installed ? account.auth.signOut({ scope: "local" }) : { error: null };
    },
  };
  return deleteAccountAndSignOut(auth, { expectedUserId, confirmation }, (path, init) =>
    request(account.origin + path, { ...init, signal: AbortSignal.timeout(30_000) }));
}
