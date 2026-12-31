import { getTranslator } from "@moviemo/i18n";
import { getClientLocale, useI18n } from "@moviemo/i18n/client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { createDeviceArchive, type LocalArchive } from "../archive/device-archive";
import { createArchiveStorage, createDeviceStorage, quarantineDeviceSession } from "../session-crypto";
import { createAccount, type Account } from "./account";
import { useAppleCredential } from "./apple-credential";
import { loadPublicConfig } from "./config";
import { MembershipBoundary, WithdrawalSheet } from "./account-settings";
import { preparePKCE } from "./pkce";
import { authMessage } from "./messages";
import { BackupUnavailable, LoginSheet } from "./login-sheet";
import { recoveryProject } from "./recovery";
import { guestDraftScope } from "../list-guest-store";
import { guestTierDrafts } from "../tier-draft-storage";
import { loginMethods } from "./login-methods";
import { showAlert } from "../app-alert";

interface AuthValue {
  deviceArchive: LocalArchive;
  project?: string;
  session: Session | null;
  loading: boolean;
  sessionFailed: boolean;
  loginVisible: boolean;
  openLogin: () => void;
  registerPendingBoard: () => () => void;
  openPasswordReset: () => void;
  openWithdrawal: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider가 필요해요.");
  return value;
}

export function AuthProvider({ origin, children }: { origin: string; children: ReactNode }) {
  const { t } = useI18n();
  const [deviceArchive] = useState(() => createDeviceArchive(origin, () => createArchiveStorage(origin)));
  const [account, setAccount] = useState<Account | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginVisible, setLoginVisible] = useState(false);
  const [withdrawalId, setWithdrawalId] = useState<string>();
  const [resetUserId, setResetUserId] = useState<string>();
  const [problem, setProblem] = useState<{ message: string; project?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const pendingBoards = useRef(new Set<symbol>());
  const registerPendingBoard = useCallback(() => {
    const board = Symbol();
    pendingBoards.current.add(board);
    return () => { pendingBoards.current.delete(board); };
  }, []);

  useAppleCredential(account, session);

  useEffect(() => {
    let active = true;
    let disconnect: (() => void) | undefined;
    let project: string | undefined;

    async function restore() {
      const config = await loadPublicConfig(origin, __DEV__);
      if (!active) return;
      preparePKCE();
      project = config.url;
      const storage = await createDeviceStorage(origin, project);
      if (!active) return;
      const current = createAccount(origin, config, storage, fetch, (sourceId, targetId) =>
        guestTierDrafts.moveToAccount(origin, config.url, sourceId, targetId),
      );
      const { auth } = current;
      disconnect = () => { void auth.dispose(); };
      const restored = await current.openSession(deviceArchive, async () => {
        // 기기 전용 초안은 사용자가 편집기에서 선택한 계정에만 넘긴다.
        const scope = guestDraftScope(origin, config.url, undefined);
        return guestTierDrafts.read(scope).then(draft => draft !== null, () => true);
      });
      if (restored) {
        const userId = restored.user.id;
        // 이전 버전에서 편집기를 거치지 않고 가입한 경우에도 본인 초안을 복구한다.
        await guestTierDrafts.moveToAccount(origin, config.url, userId, userId).catch(() => {
          if (!active) return;
          const t = getTranslator(getClientLocale());
          showAlert(t("로그인 전 초안은 기기에 남아 있어요."), t("저장 공간을 확인하고 앱을 다시 열어 주세요."));
        });
      }
      if (!active) return;
      setAccount(current);
      setSession(restored);
      if (current.guests.recoveryLoginRequired || current.signupLoginRequired) {
        setLoginVisible(true);
      } else if (restored) {
        setLoginVisible(Boolean(current.passwordSetupUserId));
      }
      const { data } = auth.onAuthStateChange((event, nextSession) => {
        if (!active || event === "INITIAL_SESSION") return;
        setSession(nextSession);
        if (event === "SIGNED_OUT") {
          setResetUserId(undefined);
          setLoading(true);
          setWithdrawalId(undefined);
          setAccount(null);
          setAttempt(value => value + 1);
        }
      });
      const foreground = AppState.addEventListener("change", state => {
        if (state === "active") void auth.startAutoRefresh();
        else void auth.stopAutoRefresh();
      });
      if (AppState.currentState === "active") void auth.startAutoRefresh();

      disconnect = () => {
        foreground.remove();
        data.subscription.unsubscribe();
        void auth.dispose();
      };
    }
    void restore().catch(reason => {
      if (active) {
        disconnect?.();
        setProblem({ message: authMessage(reason), project: recoveryProject(reason, project) });
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      disconnect?.();
    };
  }, [origin, attempt, deviceArchive]);

  function retry() {
    setResetUserId(undefined);
    setLoading(true);
    setProblem(null);
    setAccount(null);
    setSession(null);
    setAttempt(value => value + 1);
  }

  function confirmFreshLogin(project: string) {
    showAlert(
      t("계정 연결을 다시 시작할까요?"),
      t("기기 기록은 유지하고 기존 인증 파일은 따로 보관해요. 연결했던 계정으로 다시 인증할 수 있어요. 계정에 연결하지 않은 서버의 익명 기록은 다시 열지 못할 수 있어요."),
      [
        { text: t("취소"), style: "cancel" },
        { text: t("새로 연결"), style: "destructive", onPress: () => void startFresh(project) },
      ],
    );
  }

  async function startFresh(project: string) {
    if (loading || project !== problem?.project) return;
    setLoading(true);
    try {
      await quarantineDeviceSession(origin, project);
      retry();
      setLoginVisible(true);
    } catch {
      setLoading(false);
      showAlert(t("기존 파일을 보관하지 못했어요"), t("계정 연결을 시작하지 않았어요. 잠금과 저장 공간을 확인해 주세요."));
    }
  }

  function openLogin() {
    if (loading) return;
    if (session?.user.is_anonymous && pendingBoards.current.size > 0) {
      showAlert(t("저장하지 않은 초안이 있어요"), t("계정을 연결하기 전에 리스트와 티어표의 초안을 저장하거나 버려 주세요."));
      return;
    }
    setLoginVisible(true);
  }

  function openPasswordReset() {
    if (!session || loading || loginVisible || withdrawalId) return;
    if (!loginMethods(session.user).recoveryEmail) return;
    setResetUserId(session.user.id);
  }

  function openWithdrawal() {
    if (!session || loading || loginVisible) return;
    setWithdrawalId(session.user.id);
  }

  async function signOut(afterDeletion = false) {
    if (!account || !session || loading) return;
    if (session.user.is_anonymous && !afterDeletion) {
      openLogin();
      return;
    }
    try {
      const { error } = await account.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      showAlert(t("로그아웃하지 못했어요"), t("연결 상태를 확인한 뒤 다시 시도해 주세요."));
    }
  }

  const damagedProject = problem?.project;
  const recoveryEmail = session && session.user.id === resetUserId && !session.user.is_anonymous
    ? loginMethods(session.user).recoveryEmail : undefined;
  return (
    <AuthContext.Provider value={{
      session, loading, deviceArchive, sessionFailed: problem !== null,
      loginVisible: loginVisible || Boolean(withdrawalId || recoveryEmail),
      openPasswordReset,
      openLogin, openWithdrawal, registerPendingBoard, signOut: () => signOut(), project: account?.project,
    }}>
      {session && !session.user.is_anonymous ? (
        <MembershipBoundary key={session.user.id} member={session} origin={origin} onExit={signOut}>
          {children}
          {account && recoveryEmail && (
            <LoginSheet key={recoveryEmail} account={account} deviceArchive={deviceArchive}
              recoveryMember={{ id: session.user.id, email: recoveryEmail }}
              onClose={() => setResetUserId(undefined)} onRetrySession={retry} />
          )}
          {withdrawalId === session.user.id && (
            <WithdrawalSheet key={withdrawalId} member={session} origin={origin}
              onClose={() => setWithdrawalId(undefined)}
              onExit={() => { setWithdrawalId(undefined); void signOut(); }} />
          )}
        </MembershipBoundary>
      ) : children}
      {session?.user.is_anonymous && withdrawalId === session.user.id && (
        <WithdrawalSheet key={withdrawalId} member={session} origin={origin}
          onClose={() => setWithdrawalId(undefined)}
          onExit={() => { setWithdrawalId(undefined); void signOut(true); }} />
      )}
      {loginVisible && !account && (
        <BackupUnavailable
          loading={loading}
          message={problem?.message}
          onClose={() => setLoginVisible(false)}
          onRetry={retry}
          onRecover={damagedProject ? () => confirmFreshLogin(damagedProject) : undefined}
        />
      )}
      {loginVisible && account && (
        <LoginSheet
          account={account}
          deviceArchive={deviceArchive}
          guestId={session?.user.is_anonymous ? session.user.id : undefined}
          onClose={() => setLoginVisible(false)}
          onRetrySession={retry}
        />
      )}
    </AuthContext.Provider>
  );
}
