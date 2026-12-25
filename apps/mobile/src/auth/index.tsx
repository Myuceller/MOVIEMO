import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Alert, AppState } from "react-native";
import type { PendingTransfer } from "@moviemo/api-client/guest-session";
import type { Session } from "@supabase/supabase-js";
import { createDeviceArchive, hasDeviceRecords, type LocalArchive } from "../archive/device-archive";
import { createArchiveStorage, createDeviceStorage, quarantineDeviceSession } from "../session-crypto";
import { createAccount, type Account } from "./account";
import { requiresConsent } from "./consent";
import type { WithdrawalTarget } from "./withdrawal";
import { WithdrawalSheet } from "./withdrawal-sheet";
import { authFailure, loadPublicConfig } from "./config";
import { preparePKCE } from "./pkce";
import { authMessage } from "./messages";
import { BackupUnavailable, LoginSheet } from "./login-sheet";
import { recoveryProject } from "./recovery";

interface AuthValue {
  deviceArchive: LocalArchive;
  project?: string;
  session: Session | null;
  loading: boolean;
  loginVisible: boolean;
  openLogin: () => void;
  openWithdrawal: () => void;
  signOut: () => Promise<void>;
}

async function blockArchiveDuringTransfer(): Promise<never> {
  throw authFailure("device_backup_pending");
}

const lockedArchive: LocalArchive = {
  read: blockArchiveDuringTransfer,
  write: blockArchiveDuringTransfer,
  connect: blockArchiveDuringTransfer,
};

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider가 필요해요.");
  return value;
}

export function AuthProvider({ origin, children }: { origin: string; children: ReactNode }) {
  const [deviceArchive] = useState(() => createDeviceArchive(origin, () => createArchiveStorage(origin)));
  const [account, setAccount] = useState<Account | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginVisible, setLoginVisible] = useState(false);
  const [pendingTransfer, setPendingTransfer] = useState<PendingTransfer>();
  const [withdrawal, setWithdrawal] = useState<WithdrawalTarget>();
  const pendingSignup = session && requiresConsent(session) ? session : undefined;
  const [problem, setProblem] = useState<{ message: string; project?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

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
      // 기존 기기 기록이 있으면 익명 가입이 나중에 열려도 새 빈 계정으로 바꾸지 않는다.
      const canCreateGuest = await deviceArchive.read().then(snapshot => !hasDeviceRecords(snapshot), () => false);
      if (!active) return;
      const restored = await current.restoreAccount(canCreateGuest);
      if (!active) return;
      setAccount(current);
      setSession(restored.session);
      setPendingTransfer(restored.pendingTransfer);
      if (restored.pendingTransfer) setLoginVisible(true);
      else if (restored.session && !restored.session.user.is_anonymous) setLoginVisible(requiresConsent(restored.session));
      const { data } = auth.onAuthStateChange((event, nextSession) => {
        if (!active || event === "INITIAL_SESSION") return;
        setSession(nextSession);
        if (event === "SIGNED_OUT") {
          setLoading(true);
          setLoginVisible(false);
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
    setLoading(true);
    setProblem(null);
    setAccount(null);
    setSession(null);
    setAttempt(value => value + 1);
  }

  function confirmFreshLogin(project: string) {
    Alert.alert(
      "계정 연결을 다시 시작할까요?",
      "기기 기록은 유지하고 기존 인증 파일은 따로 보관해요. 연결했던 계정으로 다시 인증할 수 있어요. 계정에 연결하지 않은 서버의 익명 기록은 다시 열지 못할 수 있어요.",
      [
        { text: "취소", style: "cancel" },
        { text: "새로 연결", style: "destructive", onPress: () => void startFresh(project) },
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
      Alert.alert("기존 파일을 보관하지 못했어요", "계정 연결을 시작하지 않았어요. 잠금과 저장 공간을 확인해 주세요.");
    }
  }

  function openLogin() {
    setLoginVisible(true);
  }

  function openWithdrawal() {
    if (!account || !session || loading || session.user.is_anonymous) return;
    setWithdrawal({ account, member: session, installed: true });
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
      Alert.alert("로그아웃하지 못했어요", "연결 상태를 확인한 뒤 다시 시도해 주세요.");
    }
  }

  const damagedProject = problem?.project;
  return (
    <AuthContext.Provider key={pendingTransfer ? "transfer" : "active"} value={{
      // 이전 완료 여부를 모르는 동안 게스트 기록과 기기 기록 모두 쓰지 않는다.
      session: pendingSignup || pendingTransfer ? null : session,
      loading: loading || Boolean(pendingTransfer),
      loginVisible: loginVisible || Boolean(withdrawal),
      deviceArchive: pendingTransfer ? lockedArchive : deviceArchive,
      openLogin, openWithdrawal, signOut, project: account?.project,
    }}>
      {children}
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
          pendingSignup={pendingSignup}
          onWithdrawLinked={member => {
            setLoginVisible(false);
            setWithdrawal({ account, member, installed: true });
          }}
          guestId={pendingTransfer?.sourceId ?? (session?.user.is_anonymous ? session.user.id : undefined)}
          resumeTargetId={pendingTransfer?.targetId}
          onClose={() => setLoginVisible(false)}
          onResumeMerge={() => {
            setLoginVisible(false);
            retry();
          }}
        />
      )}
      {withdrawal && (
        <WithdrawalSheet {...withdrawal} onClose={deleted => {
          setWithdrawal(undefined);
          if (!deleted && pendingSignup) setLoginVisible(true);
        }} />
      )}
    </AuthContext.Provider>
  );
}
