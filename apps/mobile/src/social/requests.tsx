import { getTranslator } from "@moviemo/i18n";
import { getClientLocale, useI18n } from "@moviemo/i18n/client";
import {
  createContext, useContext, useEffect, useRef, useState,
  type ReactNode,
} from "react";
import { useIsFocused } from "@react-navigation/native";
import { Alert, AppState, Text, View } from "react-native";
import { ApiError, requestJson } from "../native-api";
import { getMemberToken, type SocialScreenProps } from "./model";
import { Action, Loading, useSocialStyles } from "./ui";

const SocialRefreshContext = createContext<{ revision: number; refresh: () => void } | null>(null);

// 이미 열려 있는 다른 탭에서도 차단 전의 프로필이나 기록을 다시 표시하지 않는다.
export function SocialRefreshProvider({ children }: { children: ReactNode }) {
  const [revision, setRevision] = useState(0);
  return (
    <SocialRefreshContext.Provider value={{ revision, refresh: () => setRevision(value => value + 1) }}>
      {children}
    </SocialRefreshContext.Provider>
  );
}

export function useSocialRefresh() {
  const context = useContext(SocialRefreshContext);
  if (!context) throw new Error("SocialRefreshProvider가 필요해요.");
  return context;
}

export interface SocialAccount extends SocialScreenProps {
  userId: string | null;
  token?: string;
  isMember: boolean;
}

export const SocialContext = createContext<SocialAccount | null>(null);

export function useAccount() {
  const account = useContext(SocialContext);
  if (!account) throw new Error("친구 화면에 계정 정보가 필요해요.");
  return account;
}

function messageForError(error: unknown) {
  const t = getTranslator(getClientLocale());
  if (!(error instanceof ApiError)) return t("네트워크 연결을 확인한 뒤 다시 시도해 주세요.");
  if (error.status === 401) return t("인증 시간이 만료됐어요. 계정을 다시 연결해 주세요.");
  if (error.status === 429) return t("요청이 많아요. 잠시 후 다시 시도해 주세요.");
  return error.message;
}

type ResponseState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T; refreshError?: string };

interface ResourceProps<T> {
  path: string;
  memberTokenOnly?: boolean;
  placeholder?: ReactNode;
  refreshWhileVisible?: boolean;
  children: (result: T) => ReactNode;
}

export function Resource<T>(props: ResourceProps<T>) {
  const { revision } = useSocialRefresh();
  const [attempt, setAttempt] = useState(0);
  return (
    <Request<T>
      key={props.path + ":" + attempt + ":" + (props.path === "/api/profile" ? 0 : revision)}
      {...props}
      onRetry={() => setAttempt(count => count + 1)}
    />
  );
}

function Request<T>({
  path, memberTokenOnly, placeholder, children, onRetry, refreshWhileVisible,
}: ResourceProps<T> & { onRetry: () => void }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const account = useAccount();
  const { origin } = account;
  const token = memberTokenOnly ? getMemberToken(account) : account.token;
  const [result, setResult] = useState<ResponseState<T>>({ status: "loading" });
  const focused = useIsFocused();
  const enabled = !refreshWhileVisible || focused;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let loading = false;
    async function load() {
      if (loading || signal.aborted) return;
      loading = true;
      try {
        // 공개 피드에도 게스트와 회원의 차단 관계를 적용한다.
        const data = await requestJson<T>(origin, path, token, { signal });
        if (!signal.aborted) setResult({ status: "ready", data });
      } catch (error) {
        if (signal.aborted) return;
        const message = messageForError(error);
        // 연결 오류에는 작성 중인 폼을 유지하되 권한이 사라진 그룹은 더 이상 표시하지 않는다.
        const retryable = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
        setResult(previous => {
          if (previous.status === "ready" && retryable) return { ...previous, refreshError: message };
          return { status: "error", message };
        });
      } finally {
        loading = false;
      }
    }
    void load();
    if (!refreshWhileVisible) return () => controller.abort();

    const foreground = AppState.addEventListener("change", visibility => {
      if (visibility === "active") void load();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void load();
    }, 30_000);
    return () => {
      foreground.remove();
      clearInterval(timer);
      controller.abort();
    };
  }, [origin, path, token, enabled, refreshWhileVisible]);

  if (result.status === "loading") return placeholder ?? <Loading />;
  if (result.status === "error") {
    return (
      <View style={styles.center}>
        <Text accessibilityRole="alert" style={styles.caption}>{result.message}</Text>
        <Action label={t("다시 시도")} onPress={onRetry} />
      </View>
    );
  }
  return (
    <>
      {result.refreshError && <Text accessibilityRole="alert" style={styles.caption}>{result.refreshError}</Text>}
      {children(result.data)}
    </>
  );
}

export function useMutation() {
  const { t } = useI18n();
  const { origin, token } = useAccount();
  const active = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
    };
  }, []);

  async function save<T = unknown>(
    path: string,
    method: "POST" | "PATCH" | "PUT" | "DELETE",
    body?: unknown,
    onSuccess?: () => void,
  ): Promise<T | undefined> {
    if (!token || active.current || !mounted.current) return;
    const controller = new AbortController();
    active.current = controller;
    setSaving(true);
    try {
      const data = await requestJson<T>(origin, path, token, { method, body, signal: controller.signal });
      if (controller.signal.aborted) return;
      onSuccess?.();
      return data;
    } catch (error) {
      if (!controller.signal.aborted) Alert.alert(t("저장하지 못했어요"), messageForError(error));
    } finally {
      if (!controller.signal.aborted) setSaving(false);
      active.current = null;
    }
  }
  return { save, saving };
}
