import {
  isAuthSessionMissingError, type Session, type SupabaseClient, type SupportedStorage,
} from "@supabase/supabase-js";

type SessionTokens = Pick<Session, "access_token" | "refresh_token">;
type SessionAuth = Pick<SupabaseClient["auth"], "getSession" | "signInAnonymously" | "setSession">;

type SavedGuest = {
  guestId: string;
  tokens: SessionTokens;
};

type LegacyTransfer = {
  scope: "account";
  sourceId: string;
  targetId: string;
  tokens: SessionTokens;
};

type OpenSessionOptions = {
  createAnonymous?: boolean | (() => Promise<boolean>);
};

type GuestSessionOptions = {
  auth: SessionAuth;
  storage: SupportedStorage;
  storageKey: string;
  requireStorage: () => Promise<void>;
  validateSession: (tokens: SessionTokens) => Promise<Session>;
  onDraftTransfer?: (sourceId: string, targetId: string) => Promise<void>;
  request: typeof fetch;
};

function accountError(code: string) {
  return Object.assign(new Error(code), { code });
}

function readTokens(session: Session): SessionTokens {
  return { access_token: session.access_token, refresh_token: session.refresh_token };
}

export function requiresSessionReauthentication(error: unknown) {
  if (!error || typeof error !== "object") return false;
  // Supabase SDK는 session_not_found 응답을 원래 코드가 없는 전용 오류로 변환한다.
  if (isAuthSessionMissingError(error)) return true;
  if ("status" in error && (error.status === 401 || error.status === 403)) return true;
  return "code" in error && [
    "bad_jwt", "session_expired", "session_not_found", "refresh_token_not_found", "refresh_token_already_used",
  ].includes(String(error.code));
}

function parseStoredSession(value: string) {
  try {
    const stored = JSON.parse(value);
    const tokens = stored?.tokens;
    if (typeof tokens?.access_token !== "string" || !tokens.access_token ||
        typeof tokens.refresh_token !== "string" || !tokens.refresh_token) {
      throw accountError("session_storage_unavailable");
    }
    return stored;
  } catch {
    throw accountError("session_storage_unavailable");
  }
}

function parseLegacyTransfer(value: string): LegacyTransfer {
  const pending = parseStoredSession(value);
  if (typeof pending.sourceId !== "string" || !pending.sourceId ||
      typeof pending.targetId !== "string" || !pending.targetId) {
    throw accountError("session_storage_unavailable");
  }
  if (pending.scope !== "account") throw accountError("legacy_guest_session");
  return pending;
}

export async function requireGuestSession(auth: Pick<SessionAuth, "getSession">, expectedId: string) {
  const { data, error } = await auth.getSession();
  if (error) throw error;
  if (!data.session?.user.is_anonymous || data.session.user.id !== expectedId) throw accountError("account_changed");
  return data.session;
}

export function createGuestSessionManager(options: GuestSessionOptions) {
  const { auth, storage, storageKey, requireStorage, request, validateSession } = options;
  const savedGuestKey = storageKey + "-saved-guest";
  const pendingKey = storageKey + "-pending-account";
  const lockName = storageKey + "-account-change";
  let opening: Promise<Session | null> | undefined;
  let recoveryLoginRequired = false;
  let queue = Promise.resolve();

  // 로그인 화면과 홈이 함께 열려도 잠금을 얻은 뒤 저장된 세션을 다시 확인한다.
  async function withAccountLock<T>(action: () => Promise<T>): Promise<T> {
    if (globalThis.navigator?.locks) return navigator.locks.request(lockName, action);
    const result = queue.then(action);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function saveGuest(guest: Session) {
    const saved: SavedGuest = { guestId: guest.user.id, tokens: readTokens(guest) };
    await storage.setItem(savedGuestKey, JSON.stringify(saved));
  }

  // 회원 세션이 사라진 경우에만 원래 게스트를 복원한다. 다른 ID나 회원으로 바뀐
  // 인증 정보가 주 세션에 저장되지 않도록 별도의 인증 클라이언트에서 먼저 확인한다.
  async function restoreGuest(value: string) {
    const saved: SavedGuest = parseStoredSession(value);
    if (typeof saved.guestId !== "string" || !saved.guestId) {
      throw accountError("session_storage_unavailable");
    }
    let guest: Session;
    try {
      guest = await validateSession(saved.tokens);
    } catch (error) {
      if (requiresSessionReauthentication(error)) throw accountError("guest_session_expired");
      throw error;
    }
    if (guest.user.id !== saved.guestId || guest.user.is_anonymous !== true) {
      throw accountError("guest_session_expired");
    }
    // 검증 과정에서 갱신된 토큰은 주 세션 복원이 중단돼도 다시 사용할 수 있어야 한다.
    await saveGuest(guest);
    const active = await auth.getSession();
    if (active.error) throw active.error;
    if (active.data.session) return active.data.session;
    const { data, error } = await auth.setSession(readTokens(guest));
    if (error) throw error;
    if (data.session?.user.id !== saved.guestId || !data.session.user.is_anonymous) {
      throw accountError("account_changed");
    }
    await storage.removeItem(savedGuestKey);
    return data.session;
  }

  // 구버전에서 응답을 받지 못한 경우에만 완료 여부를 조회한다.
  // 구 서버에서는 POST가 실제 병합을 수행하므로 재전송하지 않는다.
  async function checkLegacyTransfer(pending: LegacyTransfer, member: Session) {
    const { sourceId, targetId } = pending;
    if (member.user.id !== targetId || member.user.is_anonymous !== false || sourceId === targetId) {
      throw accountError("merge_conflict");
    }
    const guest = await requireGuestSession(auth, sourceId);
    const tokens = readTokens(member);
    await storage.setItem(pendingKey, JSON.stringify({ ...pending, tokens }));
    let response: Response;
    try {
      response = await request("/api/archive/merge", {
        method: "GET",
        headers: {
          Authorization: "Bearer " + member.access_token,
          "X-Anonymous-Authorization": "Bearer " + guest.access_token,
          "X-Merge-Scope": "account",
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw accountError("merge_pending");
    }
    const result = await response.json().catch(() => null);
    if (response.status === 410 && result?.error?.code === "ACCOUNT_MERGE_DISABLED") {
      const currentGuest = await requireGuestSession(auth, sourceId);
      await storage.removeItem(pendingKey);
      recoveryLoginRequired = false;
      return currentGuest;
    }
    // 서버가 두 계정으로 복구할 수 없다고 확인한 경우에만 인증 파일 복구 옵션을 제공한다.
    const errorCode = result?.error?.code;
    if ((response.status === 409 && ["ARCHIVE_ALREADY_MERGED", "ACCOUNT_CHANGED"].includes(errorCode)) ||
        (response.status === 401 && errorCode === "INVALID_SESSION")) {
      throw accountError("legacy_guest_session");
    }
    if (!response.ok || result?.merged !== true) throw accountError("merge_pending");

    try {
      await requireGuestSession(auth, sourceId);
      await options.onDraftTransfer?.(sourceId, targetId);
      const { data, error } = await auth.setSession(tokens);
      if (error || data.session?.user.id !== targetId) throw accountError("merge_pending");
      await storage.removeItem(pendingKey);
      recoveryLoginRequired = false;
      return data.session;
    } catch {
      throw accountError("merge_pending");
    }
  }

  async function openSession({ createAnonymous = true }: OpenSessionOptions) {
    await requireStorage();
    const { data, error } = await auth.getSession();
    if (error) throw error;
    const session = data.session;
    const pendingValue = await storage.getItem(pendingKey);
    if (pendingValue) {
      const pending = parseLegacyTransfer(pendingValue);
      if (session?.user.id === pending.sourceId && session.user.is_anonymous) {
        let target: Session;
        try {
          target = await validateSession(pending.tokens);
        } catch (error) {
          if (!requiresSessionReauthentication(error)) throw error;
          // 인증만 다시 받는다. 사용자가 승인한 두 ID는 보존해 다른 계정으로의 재시도를 막는다.
          recoveryLoginRequired = true;
          return session;
        }
        return checkLegacyTransfer(pending, target);
      }
      // 로그아웃하거나 다른 계정으로 전환한 뒤에는 이전 세션을 복원하지 않는다.
      await storage.removeItem(pendingKey);
    }
    if (session) {
      // 회원 전환 전에 앱이 닫혔다면 남은 복사본을 제거한다. 이후 게스트 삭제 시 복원하지 않는다.
      if (session.user.is_anonymous) await storage.removeItem(savedGuestKey);
      return session;
    }
    const savedGuest = await storage.getItem(savedGuestKey);
    if (savedGuest) return restoreGuest(savedGuest);
    if (!createAnonymous) return null;
    if (typeof createAnonymous === "function" && !(await createAnonymous())) return null;
    const signup = await auth.signInAnonymously();
    // 익명 가입을 아직 열지 않은 프로젝트에서는 기존 둘러보기와 소셜 로그인을 제공한다.
    if (signup.error?.code === "anonymous_provider_disabled") return null;
    if (signup.error) throw signup.error;
    if (!signup.data.session?.user.is_anonymous) throw accountError("account_changed");
    return signup.data.session;
  }

  async function requireLinkableGuest(sourceId: string) {
    await requireStorage();
    const guest = await requireGuestSession(auth, sourceId);
    if (await storage.getItem(pendingKey)) throw accountError("merge_pending");
    return guest;
  }

  return {
    get recoveryLoginRequired() { return recoveryLoginRequired; },
    open(options: OpenSessionOptions = {}) {
      opening ??= withAccountLock(() => openSession(options)).finally(() => { opening = undefined; });
      return opening;
    },
    requireLinkableGuest,
    acceptLinkedSession(sourceId: string, linked: Session) {
      return withAccountLock(async () => {
        await requireLinkableGuest(sourceId);
        if (linked.user.id !== sourceId || linked.user.is_anonymous !== false) throw accountError("account_changed");
        await storage.removeItem(savedGuestKey);
        await options.onDraftTransfer?.(sourceId, linked.user.id);
        const { data, error } = await auth.setSession(readTokens(linked));
        if (error) throw error;
        if (data.session?.user.id !== sourceId || data.session.user.is_anonymous) throw accountError("account_changed");
        return data.session;
      });
    },
    signInSeparately(guestId: string, member: Session) {
      return withAccountLock(async () => {
        await requireStorage();
        const guest = await requireGuestSession(auth, guestId);
        if (!member.user.id || member.user.id === guestId || member.user.is_anonymous !== false) {
          throw accountError("account_changed");
        }
        const previous = await storage.getItem(pendingKey);
        if (previous) {
          const pending = parseLegacyTransfer(previous);
          if (pending.sourceId !== guestId) throw accountError("account_changed");
          return checkLegacyTransfer(pending, member);
        }
        // 게스트를 보관하지 못하면 현재 세션을 교체하지 않는다.
        await saveGuest(guest);
        try {
          const { data, error } = await auth.setSession(readTokens(member));
          if (error) throw error;
          if (data.session?.user.id !== member.user.id || data.session.user.is_anonymous) {
            throw accountError("account_changed");
          }
          return data.session;
        } catch (error) {
          // SDK가 회원 세션을 이미 저장했을 수도 있다. 원래 게스트가 남아 있을 때만 정리한다.
          const activeGuest = await requireGuestSession(auth, guestId).catch(() => null);
          if (activeGuest) await storage.removeItem(savedGuestKey);
          throw error;
        }
      });
    },
  };
}
