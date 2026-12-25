export const deletionConfirmation = "회원 탈퇴";

interface AccountAuth {
  getSession(): Promise<{
    data: { session: { user: { id: string }; access_token: string } | null };
    error: unknown;
  }>;
  signOut(options: { scope: "local" }): Promise<{ error: unknown }>;
}

export type AccountDeletionResult =
  | { status: "deleted" | "cleanup_pending"; signOutFailed: boolean }
  | { status: "reauthenticate" | "account_changed" | "uncertain" | "in_progress" }
  | { status: "failed"; message: string };

export async function signOutMatchingAccount(auth: AccountAuth, expectedUserId: string) {
  try {
    const { data, error } = await auth.getSession();
    if (error) return "failed";
    if (!data.session) return "signed_out";
    if (data.session.user.id !== expectedUserId) return "account_changed";
    const result = await auth.signOut({ scope: "local" });
    return result.error ? "failed" : "signed_out";
  } catch {
    return "failed";
  }
}

export async function deleteAccountAndSignOut(
  auth: AccountAuth,
  { expectedUserId, confirmation }: { expectedUserId: string; confirmation: string },
  request: typeof fetch = fetch,
): Promise<AccountDeletionResult> {
  if (confirmation !== deletionConfirmation) {
    return { status: "failed", message: "확인 문구를 정확히 입력해 주세요." };
  }
  const current = await auth.getSession().catch(() => null);
  if (!current?.data.session || current.error) return { status: "reauthenticate" };
  const session = current.data.session;
  if (session.user.id !== expectedUserId) return { status: "account_changed" };

  // 연결이 끊긴 뒤에는 서버에서 이미 탈퇴가 진행됐을 수 있어 자동으로 재시도하지 않는다.
  const response = await request("/api/account", {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    cache: "no-store",
    redirect: "error",
    body: JSON.stringify({ expectedUserId, confirmation }),
  }).catch(() => null);
  if (!response) return { status: "uncertain" };
  if (response.status === 401) return { status: "reauthenticate" };
  if (response.status !== 204) {
    const body: unknown = await response.json().catch(() => null);
    if (!body || typeof body !== "object") return { status: "uncertain" };
    if (!response.ok) {
      const error = "error" in body ? body.error : null;
      if (!error || typeof error !== "object" || !("code" in error)) return { status: "uncertain" };
      return deletionError(error.code);
    }
    if (response.status !== 202 || !("status" in body) || body.status !== "cleanup_pending") {
      return { status: "uncertain" };
    }
  }

  const signOut = await signOutMatchingAccount(auth, expectedUserId);
  return {
    status: response.status === 204 ? "deleted" : "cleanup_pending",
    signOutFailed: signOut === "failed",
  };
}

function deletionError(code: unknown): AccountDeletionResult {
  if (code === "REAUTHENTICATION_REQUIRED") {
    return { status: "reauthenticate" };
  }
  if (code === "ACCOUNT_CHANGED") return { status: "account_changed" };
  if (code === "DELETION_IN_PROGRESS") return { status: "in_progress" };
  if (code === "DELETION_UNCERTAIN") return { status: "uncertain" };
  if (code === "KAKAO_UNLINK_FAILED" || code === "KAKAO_UNLINK_UNAVAILABLE") {
    return {
      status: "failed",
      message: "카카오 연결 해제를 확인하지 못했어요. 잠시 후 다시 시도하거나 계정 문의를 이용해 주세요.",
    };
  }
  return { status: "failed", message: "탈퇴 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요." };
}
