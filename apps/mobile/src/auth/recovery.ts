import { authFailure } from "./config";

export function failureCode(reason: unknown) {
  return reason && typeof reason === "object" && "code" in reason ? String(reason.code) : "";
}

export function recoveryProject(reason: unknown, project?: string) {
  const code = failureCode(reason);
  return code === "session_storage_unavailable" || code === "legacy_guest_session" ? project : undefined;
}

interface SessionDirectory {
  readonly exists: boolean;
  rename(name: string): void;
}

export function sessionDirectoryName(scope: string) {
  if (!/^[a-f0-9]{64}$/.test(scope)) throw authFailure("session_storage_unavailable");
  return "moviemo-" + scope;
}

// 서버·프로젝트의 해시로 정한 디렉터리 한 곳만 같은 부모 아래에서 이름을 바꾼다.
export function quarantineDirectory(scope: string, nonce: string, openDirectory: (name: string) => SessionDirectory) {
  const activeName = sessionDirectoryName(scope);
  const backupName = activeName + "-backup-" + nonce;
  if (!/^[a-f0-9-]{36}$/.test(nonce)) throw authFailure("session_storage_unavailable");
  const active = openDirectory(activeName);
  if (!active.exists || openDirectory(backupName).exists) throw authFailure("session_storage_unavailable");
  active.rename(backupName);
}

function hasTokens(value: { access_token?: unknown; refresh_token?: unknown } | undefined) {
  return typeof value?.access_token === "string" && value.access_token.length > 0
    && typeof value.refresh_token === "string" && value.refresh_token.length > 0;
}

// SDK는 손상된 JSON을 읽을 때 세션을 지울 수 있다. 먼저 읽기 전용으로 확인한다.
export async function checkStoredAccount(
  storage: { getItem(key: string): Promise<string | null> },
  sessionKey: string,
) {
  let legacyGuest = false;
  try {
    const current = await storage.getItem(sessionKey);
    if (current !== null) {
      const session = JSON.parse(current);
      legacyGuest = session?.user?.is_anonymous === true;
      if (!hasTokens(session) || typeof session.expires_at !== "number" ||
          typeof session.user?.id !== "string" || !session.user.id) {
        throw new Error();
      }
    }
    const pending = await storage.getItem(sessionKey + "-pending-account");
    if (pending !== null) {
      legacyGuest = true;
      const transfer = JSON.parse(pending);
      if (!hasTokens(transfer?.tokens) || typeof transfer.sourceId !== "string" ||
          typeof transfer.targetId !== "string" || !transfer.sourceId || !transfer.targetId) {
        throw new Error();
      }
    }
  } catch {
    throw authFailure("session_storage_unavailable");
  }
  // 이전 개발 빌드의 익명 세션을 회원 API에 보내거나 미완료 서버 이전을 자동 재시도하지 않는다.
  if (legacyGuest) throw authFailure("legacy_guest_session");
}
