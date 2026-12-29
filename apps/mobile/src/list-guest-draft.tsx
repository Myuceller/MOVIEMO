import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Text, View } from "react-native";
import { Action, useUiStyles } from "./archive/components";
import { createArchiveStorage } from "./session-crypto";
import { createGuestDraftStore } from "./list-guest-store";
import type { BoardDraft } from "./list-model";

const drafts = createGuestDraftStore(createArchiveStorage);
// 로그인 직전 편집기에서 명시적으로 건넨 객체만 연결 성공 시 기기 초안을 정리할 수 있다.
const loginTransfers = new WeakMap<BoardDraft, string>();

export function GuestDraftDirectory({ scope, disabled, onOpen }: {
  scope: string;
  disabled: boolean;
  onOpen: (draft?: BoardDraft) => void;
}) {
  const { t } = useI18n();
  const styles = useUiStyles();
  const [draft, setDraft] = useState<BoardDraft | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    let active = true;
    void drafts.read(scope).then(stored => {
      if (active) setDraft(stored);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [scope, attempt]);

  async function discard() {
    setRemoving(true);
    try {
      await drafts.discard(scope);
      setDraft(null);
      setFailed(false);
    } catch {
      Alert.alert(t("기기 초안을 지우지 못했어요."), t("다시 시도해 주세요."));
    } finally {
      setRemoving(false);
    }
  }

  function confirmDiscard() {
    Alert.alert(t("기기의 티어표 초안을 삭제할까요?"), t("관람 기록과 별점은 그대로 남아요."), [
      { text: t("취소"), style: "cancel" },
      { text: t("초안 삭제"), style: "destructive", onPress: () => void discard() },
    ]);
  }

  if (!failed && draft === undefined) return <ActivityIndicator />;
  if (!failed && draft === null) return (
    <Action label={t("계정 없이 티어표 만들기")} disabled={disabled} onPress={() => onOpen()} />
  );
  return (
    <View style={{ gap: 12 }}>
      {failed ? (
        <>
          <Text accessibilityRole="alert" style={styles.muted}>{t("기기 초안을 읽지 못했어요. 기존 초안은 덮어쓰지 않았어요.")}</Text>
          <Action label={t("다시 확인")} disabled={removing} onPress={() => {
            setFailed(false);
            setDraft(undefined);
            setAttempt(value => value + 1);
          }} />
        </>
      ) : draft && (
        <>
          <Text style={styles.subheading}>{draft.title.trim() || t("제목 없는 티어표")} · {t("{count}편", { count: draft.items.length })}</Text>
          <Action label={t("기기 초안 이어서 편집")} disabled={disabled || removing} onPress={() => onOpen(draft)} />
        </>
      )}
      <Action secondary label={t("기기 초안 삭제")} disabled={removing || disabled} onPress={confirmDiscard} />
    </View>
  );
}

export function useGuestDraft(scope: string | undefined, draft: BoardDraft, transferred?: BoardDraft) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const leaving = useRef(false);

  useEffect(() => {
    if (!transferred || scope) return;
    const source = loginTransfers.get(transferred);
    if (!source) return;
    loginTransfers.delete(transferred);
    void drafts.discard(source).catch(() => {
      Alert.alert(t("이전 기기 초안을 삭제하지 못했어요."), t("계정에 저장하기 전의 초안이 이 기기에 남아 있어요."));
    });
  }, [transferred, scope, t]);

  useEffect(() => {
    if (!scope) return;
    let active = true;
    function persist(key: string) {
      if (leaving.current) return;
      void drafts.write(key, draft).then(() => {
        if (active) setFailed(false);
      }).catch(() => {
        if (active) setFailed(true);
      });
    }
    const timer = setTimeout(() => persist(scope), 400);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background") persist(scope);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [scope, draft]);

  function confirmExit(exit: () => void) {
    if (!scope || leaving.current) return;
    const key = scope;
    async function finish(keep: boolean) {
      leaving.current = true;
      try {
        if (keep) await drafts.write(key, draft);
        else await drafts.discard(key);
        exit();
      } catch {
        leaving.current = false;
        setFailed(true);
        Alert.alert(keep ? t("기기 초안을 저장하지 못했어요.") : t("기기 초안을 지우지 못했어요."), t("작성한 내용은 편집기에 남아 있어요."));
      }
    }
    Alert.alert(t("티어표 편집을 마칠까요?"), t("이 기기에 초안을 보관하면 나중에 이어서 편집할 수 있어요."), [
      { text: t("계속 편집"), style: "cancel" },
      { text: t("초안 삭제"), style: "destructive", onPress: () => void finish(false) },
      { text: t("초안 보관"), onPress: () => void finish(true) },
    ]);
  }

  function connect(onConnect: (value: BoardDraft) => void) {
    if (!scope) return;
    loginTransfers.set(draft, scope);
    onConnect(draft);
  }

  return { failed, confirmExit, connect };
}
