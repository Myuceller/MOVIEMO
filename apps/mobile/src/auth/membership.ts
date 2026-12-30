import { MOBILE_APP_ID } from "@moviemo/types";
import { defineMessage, getTranslator } from "@moviemo/i18n";
import { getClientLocale } from "@moviemo/i18n/store";
import { signupDocuments } from "@moviemo/domain/signup-documents";
import type { Session } from "@supabase/supabase-js";
import { ApiError, requestJson } from "../native-api";
import { authFailure } from "./config";

export interface Agreements {
  ageConfirmed: boolean;
  termsAccepted: boolean;
  privacyAcknowledged: boolean;
}

export function emptyAgreements(): Agreements {
  return { ageConfirmed: false, termsAccepted: false, privacyAcknowledged: false };
}

export function hasAllAgreements(value: Agreements) {
  return value.ageConfirmed && value.termsAccepted && value.privacyAcknowledged;
}

export type MemberCredentials = Pick<Session, "access_token"> & {
  user: Pick<Session["user"], "id" | "is_anonymous">;
};

function requireMember({ access_token, user }: MemberCredentials) {
  if (!access_token || !user.id || user.is_anonymous) throw authFailure("account_changed");
}

// 예전 동의의 유효 여부와 가입일 예외는 웹과 같은 서버에서만 판단한다.
export async function checkMembership(origin: string, member: MemberCredentials) {
  requireMember(member);
  try {
    const result = await requestJson<{ user: { id: string } }>(origin, "/api/auth/me", member.access_token);
    if (result?.user?.id !== member.user.id) throw authFailure("account_changed");
    return "ready";
  } catch (error) {
    if (error instanceof ApiError && error.status === 403 && error.code === "SIGNUP_CONSENT_REQUIRED") {
      return "consent";
    }
    throw error;
  }
}

export async function saveAgreements(origin: string, member: MemberCredentials, agreements: Agreements) {
  requireMember(member);
  if (!hasAllAgreements(agreements)) throw authFailure("CONSENT_REQUIRED");
  await requestJson<void>(origin, "/api/auth/signup-consent", member.access_token, {
    method: "POST",
    body: {
      ...signupDocuments,
      ageConfirmed: agreements.ageConfirmed,
      termsAccepted: agreements.termsAccepted,
      privacyAcknowledged: agreements.privacyAcknowledged,
    },
  });
}

// 기존 로그인과 새 이메일 가입은 같은 인증 API로 돌아온다. 해당 가입에서 직접 확인한 항목만 저장한다.
export async function prepareMembership(
  origin: string, member: MemberCredentials, signal: AbortSignal, accepted?: Agreements,
) {
  const status = await checkMembership(origin, member);
  if (status === "consent" && accepted && !signal.aborted) {
    await saveAgreements(origin, member, accepted);
    return "ready";
  }
  return status;
}

export const withdrawalPhrase = defineMessage("회원 탈퇴");
export const guestDeletionPhrase = defineMessage("게스트 삭제");

export async function withdrawMember(
  origin: string, member: MemberCredentials, confirmation: string, requestUnlinkCode?: () => Promise<string | null>,
) {
  const guestDeletion = member.user.is_anonymous === true;
  if (!member.user.id || !member.access_token || (guestDeletion && requestUnlinkCode)) {
    throw authFailure("account_changed");
  }
  const phrase = guestDeletion ? guestDeletionPhrase : withdrawalPhrase;
  // 입력한 언어의 문구를 먼저 검증하고, 서버에는 기존 확인 값을 보낸다.
  const expectedPhrase = getTranslator(getClientLocale())(phrase);
  if (!expectedPhrase || confirmation !== expectedPhrase) throw authFailure("CONFIRMATION_REQUIRED");
  const appleAuthorizationCode = await requestUnlinkCode?.();
  if (appleAuthorizationCode === null) return "cancelled";
  const result = await requestJson<{ status: string } | undefined>(origin, "/api/account", member.access_token, {
    method: "DELETE",
    guestDeletion,
    expectedJsonStatus: 202,
    body: {
      expectedUserId: member.user.id,
      confirmation: phrase,
      appleAuthorizationCode,
      appleBundleId: appleAuthorizationCode ? MOBILE_APP_ID : undefined,
    },
  });
  if (result === undefined) return "deleted";
  if (result?.status === "cleanup_pending") return "cleanup_pending";
  throw authFailure("DELETION_UNCERTAIN");
}
