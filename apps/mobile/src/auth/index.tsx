import { useI18n } from "@moviemo/i18n/client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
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
import { loginMethods } from "./login-methods";
import { showAlert } from "../app-alert";

interface AuthValue {
  deviceArchive: LocalArchive;
  project?: string;
  session: Session | null;
  loading: boolean;
  loginVisible: boolean;
  openLogin: () => void;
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
      const current = createAccount(origin, config, storage);
      const { auth } = current;
      disconnect = () => { void auth.dispose(); };
      const restored = await current.openSession(deviceArchive);
      if (!active) return;
      setAccount(current);
      setSession(restored);
      if (current.guests.mergeLoginRequired || current.signupLoginRequired) setLoginVisible(true);
      if (restored && !restored.user.is_anonymous) setLoginVisible(Boolean(current.passwordSetupUserId));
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
    setLoginVisible(true);
  }

  function openPasswordReset() {
    if (!session || loading || loginVisible || withdrawalId) return;
    if (!loginMethods(session.user).recoveryEmail) return;
    setResetUserId(session.user.id);
  }

  function openWithdrawal() {
    if (!session || session.user.is_anonymous || loading) return;
    setWithdrawalId(session.user.id);
  }

  async function signOut() {
    if (!account || !session || loading) return;
    if (session.user.is_anonymous) {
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
      session, loading, deviceArchive,
      loginVisible: loginVisible || Boolean(withdrawalId || recoveryEmail),
      openPasswordReset,
      openLogin, openWithdrawal, signOut, project: account?.project,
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
