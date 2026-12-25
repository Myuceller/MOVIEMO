import type { Session, SupabaseClient, SupportedStorage } from "@supabase/supabase-js";

type SessionTokens = Pick<Session, "access_token" | "refresh_token">;
type SessionAuth = Pick<SupabaseClient["auth"], "getSession" | "signInAnonymously" | "setSession">;

type PendingMerge = {
  sourceId: string;
  targetId: string;
  tokens: SessionTokens;
};

export type PendingTransfer = Pick<PendingMerge, "sourceId" | "targetId">;

type GuestSessionOptions = {
  auth: SessionAuth;
  storage: SupportedStorage;
  storageKey: string;
  requireStorage: () => Promise<void>;
  restoreTarget: (tokens: SessionTokens) => Promise<Session>;
  request: typeof fetch;
};

function accountError(code: string) {
  return Object.assign(new Error(code), { code });
}

function readTokens(session: Session): SessionTokens {
  return { access_token: session.access_token, refresh_token: session.refresh_token };
}

function parsePendingMerge(value: string): PendingMerge {
  const pending = JSON.parse(value);
  if (!pending || typeof pending.sourceId !== "string" || typeof pending.targetId !== "string" ||
      typeof pending.tokens?.access_token !== "string" || typeof pending.tokens.refresh_token !== "string") {
    throw accountError("session_storage_unavailable");
  }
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
  let queue = Promise.resolve();

  // 로그인 화면과 홈이 함께 열려도 잠금을 얻은 뒤 저장된 세션을 다시 확인한다.
  async function withAccountLock<T>(action: () => Promise<T>): Promise<T> {
    if (globalThis.navigator?.locks) return navigator.locks.request(lockName, action);
    const result = queue.then(action);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function finishMerge(sourceId: string, target: Session, resuming: boolean) {
    const source = await requireGuestSession(auth, sourceId);
    if (!target.user.id || target.user.is_anonymous !== false || target.user.id === sourceId) {
      throw accountError("account_changed");
    }
    const pending: PendingMerge = { sourceId, targetId: target.user.id, tokens: readTokens(target) };
    // 서버 커밋 직후 앱이 닫혀도 동일한 두 계정으로 요청을 다시 보낼 수 있어야 한다.
    await storage.setItem(pendingKey, JSON.stringify(pending));
    let response: Response;
    try {
      response = await request("/api/archive/merge", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + target.access_token,
          "X-Anonymous-Authorization": "Bearer " + source.access_token,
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
      // 재시도에서 인증이 거절돼도 앞선 요청이 서버에서 이미 완료됐을 수 있다.
      if (resuming || response.status === 401 || body?.error?.code === "SIGNUP_CONSENT_REQUIRED") {
        throw accountError("merge_pending");
      }
      await storage.removeItem(pendingKey);
      if (body?.error?.code === "ARCHIVE_ALREADY_MERGED") throw accountError("merge_conflict");
      throw accountError("merge_failed");
    }
    const result = await response.json().catch(() => null);
    if (result?.merged !== true) throw accountError("merge_pending");

    try {
      await requireGuestSession(auth, sourceId);
      const { data, error } = await auth.setSession(pending.tokens);
      if (error || data.session?.user.id !== target.user.id) throw accountError("merge_pending");
      await storage.removeItem(pendingKey);
      return data.session;
    } catch {
      // 이전은 끝났으므로 세션 전환이 실패해도 취소나 다른 계정으로의 이전은 허용하지 않는다.
      throw accountError("merge_pending");
    }
  }

  async function openSession(createAnonymous: boolean) {
    await requireStorage();
    const { data, error } = await auth.getSession();
    if (error) throw error;
    const session = data.session;
    const pendingValue = await storage.getItem(pendingKey);
    if (pendingValue) {
      const pending = parsePendingMerge(pendingValue);
      if (session?.user.id === pending.sourceId && session.user.is_anonymous) {
        const target = await restoreTarget(pending.tokens);
        if (target.user.id !== pending.targetId) throw accountError("account_changed");
        return finishMerge(pending.sourceId, target, true);
      }
      // 로그아웃하거나 다른 계정으로 전환한 뒤에는 이전 세션을 복원하지 않는다.
      await storage.removeItem(pendingKey);
    }
    if (session || !createAnonymous) return session;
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
    open({ createAnonymous = true } = {}) {
      opening ??= withAccountLock(() => openSession(createAnonymous)).finally(() => { opening = undefined; });
      return opening;
    },
    pendingTransfer() {
      return withAccountLock(async (): Promise<PendingTransfer | undefined> => {
        await requireStorage();
        const value = await storage.getItem(pendingKey);
        if (!value) return;
        const { sourceId, targetId } = parsePendingMerge(value);
        await requireGuestSession(auth, sourceId);
        return { sourceId, targetId };
      });
    },
    requireLinkableGuest,
    acceptLinkedSession(sourceId: string, linked: Session) {
      return withAccountLock(async () => {
        await requireLinkableGuest(sourceId);
        if (linked.user.id !== sourceId || linked.user.is_anonymous !== false) throw accountError("account_changed");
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
        return finishMerge(sourceId, target, Boolean(previous));
      });
    },
  };
}
