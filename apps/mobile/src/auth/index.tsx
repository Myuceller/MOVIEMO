import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Alert, AppState, type AlertButton } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { createDeviceStorage, quarantineDeviceSession } from "../session-crypto";
import { createAccount, type Account } from "./account";
import { loadPublicConfig } from "./config";
import { preparePKCE } from "./pkce";
import { authMessage } from "./messages";
import { LoginSheet } from "./login-sheet";
import { recoveryProject } from "./recovery";

interface AuthValue {
  session: Session | null;
  loading: boolean;
  loginVisible: boolean;
  openLogin: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider가 필요해요.");
  return value;
}

export function AuthProvider({ origin, children }: { origin: string; children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginVisible, setLoginVisible] = useState(false);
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
      const { auth, guests } = current;
      disconnect = () => { void auth.dispose(); };
      const restored = await guests.open().catch(async reason => {
        await auth.dispose();
        throw reason;
      });
      if (!active) return;
      setAccount(current);
      setSession(restored);
      const { data } = auth.onAuthStateChange((event, nextSession) => {
        if (!active || event === "INITIAL_SESSION") return;
        setSession(nextSession);
        if (event === "SIGNED_OUT") {
          setLoading(true);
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
        setProblem({ message: authMessage(reason), project: recoveryProject(reason, project) });
        setLoginVisible(false);
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      disconnect?.();
    };
  }, [origin, attempt]);

  function retry() {
    setLoading(true);
    setProblem(null);
    setAccount(null);
    setSession(null);
    setAttempt(value => value + 1);
  }

  function confirmFreshLogin(project: string) {
    Alert.alert(
      "이 기기에서 새로 로그인할까요?",
      "현재 서버의 암호화된 로그인 파일을 따로 보관하고 새로 시작해요. 회원은 같은 계정으로 다시 로그인할 수 있어요. 연동하지 않은 게스트는 기존 기록에 영구적으로 접근하지 못할 수 있어요.",
      [
        { text: "취소", style: "cancel" },
        { text: "새로 로그인", style: "destructive", onPress: () => void startFresh(project) },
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
      Alert.alert("기존 파일을 보관하지 못했어요", "새 로그인을 시작하지 않았어요. 잠금과 저장 공간을 확인해 주세요.");
    }
  }

  function openLogin() {
    if (loading) return;
    if (!account) {
      const buttons: AlertButton[] = [
        { text: "닫기", style: "cancel" },
        { text: "다시 연결", onPress: retry },
      ];
      const project = problem?.project;
      if (project) {
        buttons.push({ text: "새 로그인 준비", onPress: () => confirmFreshLogin(project) });
      }
      Alert.alert("로그인을 준비하지 못했어요", problem?.message, buttons);
      return;
    }
    setLoginVisible(true);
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

  return (
    <AuthContext.Provider value={{ session, loading, loginVisible, openLogin, signOut }}>
      {children}
      {loginVisible && account && (
        <LoginSheet
          account={account}
          guestId={session?.user.is_anonymous ? session.user.id : undefined}
          onClose={() => setLoginVisible(false)}
          onResumeMerge={() => {
            setLoginVisible(false);
            retry();
          }}
        />
      )}
    </AuthContext.Provider>
  );
}
