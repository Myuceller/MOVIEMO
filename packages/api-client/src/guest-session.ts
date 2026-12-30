import {
  isAuthSessionMissingError, type Session, type SupabaseClient, type SupportedStorage,
} from "@supabase/supabase-js";

type SessionTokens = Pick<Session, "access_token" | "refresh_token">;
type SessionAuth = Pick<SupabaseClient["auth"], "getSession" | "signInAnonymously" | "setSession">;

type PendingMerge = {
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
  restoreTarget: (tokens: SessionTokens) => Promise<Session>;
  onMergeAccepted?: (sourceId: string, targetId: string) => Promise<void>;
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

function parsePendingMerge(value: string): PendingMerge {
  const pending = JSON.parse(value);
  if (!pending || typeof pending.sourceId !== "string" || typeof pending.targetId !== "string" ||
      typeof pending.tokens?.access_token !== "string" || typeof pending.tokens.refresh_token !== "string") {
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
  const { auth, storage, storageKey, requireStorage, request, restoreTarget } = options;
  const pendingKey = storageKey + "-pending-account";
  const lockName = storageKey + "-account-change";
  let opening: Promise<Session | null> | undefined;
  let mergeLoginRequired = false;
  let queue = Promise.resolve();

  // 로그인 화면과 홈이 함께 열려도 잠금을 얻은 뒤 저장된 세션을 다시 확인한다.
  async function withAccountLock<T>(action: () => Promise<T>): Promise<T> {
    if (globalThis.navigator?.locks) return navigator.locks.request(lockName, action);
    const result = queue.then(action);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function finishMerge(sourceId: string, target: Session) {
    const source = await requireGuestSession(auth, sourceId);
    if (!target.user.id || target.user.is_anonymous !== false || target.user.id === sourceId) {
      throw accountError("account_changed");
    }
    const pending: PendingMerge = {
      scope: "account",
      sourceId,
      targetId: target.user.id,
      tokens: readTokens(target),
    };
    // 서버 커밋 직후 앱이 닫혀도 동일한 두 계정으로 요청을 다시 보낼 수 있어야 한다.
    await storage.setItem(pendingKey, JSON.stringify(pending));
    let response: Response;
    try {
      response = await request("/api/archive/merge", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + target.access_token,
          "X-Anonymous-Authorization": "Bearer " + source.access_token,
          "X-Merge-Scope": "account",
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw accountError("merge_pending");
    }
    if (!response.ok) {
      if (response.status >= 500) throw accountError("merge_pending");
      const body = await response.json().catch(() => null);
      await storage.removeItem(pendingKey);
      if (body?.error?.code === "ARCHIVE_ALREADY_MERGED") throw accountError("merge_conflict");
      throw accountError("merge_failed");
    }
    const result = await response.json().catch(() => null);
    if (result?.merged !== true) throw accountError("merge_pending");

    try {
      await requireGuestSession(auth, sourceId);
      await options.onMergeAccepted?.(sourceId, target.user.id);
      const { data, error } = await auth.setSession(pending.tokens);
      if (error || data.session?.user.id !== target.user.id) throw accountError("merge_pending");
      await storage.removeItem(pendingKey);
      mergeLoginRequired = false;
      return data.session;
    } catch {
      // 이전은 끝났으므로 세션 전환이 실패해도 취소나 다른 계정으로의 이전은 허용하지 않는다.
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
      const pending = parsePendingMerge(pendingValue);
      if (session?.user.id === pending.sourceId && session.user.is_anonymous) {
        let target: Session;
        try {
          target = await restoreTarget(pending.tokens);
        } catch (error) {
          if (!requiresSessionReauthentication(error)) throw error;
          // 인증만 다시 받는다. 사용자가 승인한 두 ID는 보존해 다른 계정으로의 재시도를 막는다.
          mergeLoginRequired = true;
          return session;
        }
        if (target.user.id !== pending.targetId) throw accountError("account_changed");
        return finishMerge(pending.sourceId, target);
      }
      // 로그아웃하거나 다른 계정으로 전환한 뒤에는 이전 세션을 복원하지 않는다.
      await storage.removeItem(pendingKey);
    }
    if (session || !createAnonymous) return session;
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
    get mergeLoginRequired() { return mergeLoginRequired; },
    open(options: OpenSessionOptions = {}) {
      opening ??= withAccountLock(() => openSession(options)).finally(() => { opening = undefined; });
      return opening;
    },
    requireLinkableGuest,
    acceptLinkedSession(sourceId: string, linked: Session) {
      return withAccountLock(async () => {
        await requireLinkableGuest(sourceId);
        if (linked.user.id !== sourceId || linked.user.is_anonymous !== false) throw accountError("account_changed");
        await options.onMergeAccepted?.(sourceId, linked.user.id);
        const { data, error } = await auth.setSession(readTokens(linked));
        if (error) throw error;
        if (data.session?.user.id !== sourceId || data.session.user.is_anonymous) throw accountError("account_changed");
        return data.session;
      });
    },
    merge(sourceId: string, target: Session) {
      return withAccountLock(async () => {
        await requireStorage();
        const previous = await storage.getItem(pendingKey);
        if (previous) {
          const pending = parsePendingMerge(previous);
          if (pending.sourceId !== sourceId || pending.targetId !== target.user.id) throw accountError("merge_conflict");
        }
        return finishMerge(sourceId, target);
      });
    },
  };
}
