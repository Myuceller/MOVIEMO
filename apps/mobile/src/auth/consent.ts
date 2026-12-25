import type { Session } from "@supabase/supabase-js";
import { isCurrentSignupConsent, needsSignupConsent, type SignupConsent } from "@moviemo/domain/signup-policy";
import { requestJson } from "../native-api";
import type { Account } from "./account";
import { authFailure } from "./config";

export function requiresConsent(session: Session) {
  return !session.user.is_anonymous && needsSignupConsent(session.user);
}

export function requireBackupMember(member: Session) {
  if (member.user.is_anonymous || !member.user.id) throw authFailure("account_changed");
  if (requiresConsent(member)) throw authFailure("SIGNUP_CONSENT_REQUIRED");
}

export async function completeSignup(
  account: Account,
  member: Session,
  consent: SignupConsent,
  installed: boolean,
) {
  if (member.user.is_anonymous || !member.user.id) throw authFailure("account_changed");
  if (!isCurrentSignupConsent(consent)) throw authFailure("CONSENT_REQUIRED");
  const client = installed ? account.auth : account.createCandidate();
  let accessToken = member.access_token;
  if (installed) {
    const { data, error } = await client.getSession();
    if (error || data.session?.user.id !== member.user.id || data.session.user.is_anonymous) {
      throw authFailure("account_changed");
    }
    accessToken = data.session.access_token;
  }
  await requestJson<void>(account.origin, "/api/auth/signup-consent", accessToken, {
    method: "POST", body: consent,
  });
  // 게스트를 덮어쓰지 않도록 새 계정은 메모리에서만 갱신한다. 서버의 동의 내역까지 확인해야 백업할 수 있다.
  const { data, error } = await client.refreshSession(installed ? undefined : { refresh_token: member.refresh_token });
  if (error) throw error;
  if (data.session?.user.id !== member.user.id) throw authFailure("account_changed");
  requireBackupMember(data.session);
  return data.session;
}
