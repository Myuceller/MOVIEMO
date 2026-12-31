import { getTranslator } from "@moviemo/i18n";
import { getClientLocale, useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { ActivityIndicator, AppState, View } from "react-native";
import { Text } from "./typography";
import { Action, useUiStyles } from "./archive/components";
import { createArchiveStorage } from "./session-crypto";
import { createGuestDraftStore, guestTransferKey, type GuestTransfer, type TransferredDraft } from "./list-guest-store";
import type { BoardDraft } from "./list-model";
import { showAlert } from "./app-alert";

const drafts = createGuestDraftStore(createArchiveStorage);
// 계정 연결을 누르면서 직접 넘긴 초안만 로그인한 회원과 연결한다.
const loginTransfers = new WeakMap<BoardDraft, GuestTransfer>();

export function useGuestTransfer(memberScope?: string, transferred?: BoardDraft) {
  const [transfer] = useState(() => transferred ? loginTransfers.get(transferred) : undefined);
  useEffect(() => {
    if (!memberScope || !transfer) return;
    void drafts.link(memberScope, transfer).catch(() => {
      const t = getTranslator(getClientLocale());
      showAlert(t("로그인 전 초안은 기기에 남아 있어요."), t("계정에서 다시 열려면 지금 편집 중인 티어표를 저장해 주세요."));
    });
  }, [memberScope, transfer]);
  return transfer;
}

export async function finishTransfer(memberScope?: string, transfer?: GuestTransfer) {
  if (!memberScope || !transfer) return;
  try {
    await drafts.complete(memberScope, transfer);
  } catch {
    const t = getTranslator(getClientLocale());
    showAlert(t("기기 초안을 삭제하지 못했어요."), t("로그인 전에 작성한 초안이 이 기기에 남아 있을 수 있어요."));
  }
}

export function GuestRecovery({ memberScope, pendingKeys, onOpen }: {
  memberScope: string;
  pendingKeys: string[];
  onOpen: (draft: BoardDraft) => void;
}) {
  const { t } = useI18n();
  const [recovery, setRecovery] = useState<TransferredDraft[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    void drafts.recover(memberScope).then(result => {
      if (current) setRecovery(result);
    }).catch(() => {
      if (current) setFailed(true);
    });
    return () => { current = false; };
  }, [memberScope, attempt]);

  if (failed) return <Action secondary label={t("로그인 전 초안 다시 확인")} onPress={() => {
    setFailed(false);
    setAttempt(value => value + 1);
  }} />;
  return recovery.filter(item => !pendingKeys.includes(guestTransferKey(item.transfer))).map(({ draft, transfer }) => (
    <Action key={guestTransferKey(transfer)} secondary label={t("로그인 전 초안 이어서 편집 · {title}", { title: draft.title || t("제목 없는 티어표") })} onPress={() => {
      loginTransfers.set(draft, transfer);
      onOpen(draft);
    }} />
  ));
}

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
      showAlert(t("기기 초안을 지우지 못했어요."), t("다시 시도해 주세요."));
    } finally {
      setRemoving(false);
    }
  }

  function confirmDiscard() {
    showAlert(t("기기의 티어표 초안을 삭제할까요?"), t("관람 기록과 별점은 그대로 남아요."), [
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

export function useGuestDraft(scope: string | undefined, draft: BoardDraft) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const leaving = useRef(false);
  const [transferId] = useState(() => randomUUID());

  useEffect(() => {
    if (!scope) return;
    let active = true;
    function persist(key: string) {
      if (leaving.current) return;
      void drafts.write(key, draft, transferId).then(() => {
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
  }, [scope, draft, transferId]);

  function confirmExit(exit: () => void) {
    if (!scope || leaving.current) return;
    const key = scope;
    async function finish(keep: boolean) {
      leaving.current = true;
      try {
        if (keep) await drafts.write(key, draft, transferId);
        else await drafts.discard(key);
        exit();
      } catch {
        leaving.current = false;
        setFailed(true);
        showAlert(keep ? t("기기 초안을 저장하지 못했어요.") : t("기기 초안을 지우지 못했어요."), t("작성한 내용은 편집기에 남아 있어요."));
      }
    }
    showAlert(t("티어표 편집을 마칠까요?"), t("이 기기에 초안을 보관하면 나중에 이어서 편집할 수 있어요."), [
      { text: t("계속 편집"), style: "cancel" },
      { text: t("초안 삭제"), style: "destructive", onPress: () => void finish(false) },
      { text: t("초안 보관"), onPress: () => void finish(true) },
    ]);
  }

  async function connect(onConnect: (value: BoardDraft) => void) {
    if (!scope || leaving.current) return;
    try {
      await drafts.write(scope, draft, transferId);
    } catch {
      setFailed(true);
      showAlert(t("기기에 초안을 보관하지 못했어요."), t("계정을 연결하기 전에 저장 공간을 확인하고 다시 시도해 주세요."));
      return;
    }
    loginTransfers.set(draft, { scope, transferId });
    onConnect(draft);
  }

  return { failed, confirmExit, connect };
}
