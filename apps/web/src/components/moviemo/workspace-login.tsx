"use client";

import { useI18n } from "@moviemo/i18n/client";
import dynamic from "next/dynamic";
import { useRef } from "react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { cancelLoginRequest, confirmInlineLogin, type LoginRequest } from "@/lib/login-action";
import { Modal } from "./ui";
import styles from "./guest-actions.module.css";

const LoginForm = dynamic(() => import("@/components/auth/login-screen").then(module => module.LoginForm), {
  loading: () => <LoadingIndicator />,
});

export function WorkspaceLogin({ request, fromRecordLink, onClose }: {
  request: LoginRequest;
  fromRecordLink: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const cancelled = useRef(false);
  const { action } = request;
  const titles = {
    "pick-movie": t("로그인하고 기록하기"),
    "record-movie": t("로그인하고 별점 남기기"),
    bookmark: t("로그인하고 찜하기"),
    filter: t("로그인하고 내 목록 보기"),
    "save-list": t("내 리스트에 저장하기"),
    "new-list": t("로그인하고 리스트 만들기"),
    "saved-lists": t("저장한 리스트 보기"),
    progress: t("로그인하고 관람률 보기"),
    print: t("내 기록 불러오기"),
    backup: t("기록 백업하기"),
  };
  function beforeClose() {
    cancelled.current = true;
    cancelLoginRequest();
    if (!fromRecordLink || !history.state?.moviemoLogin) return true;
    history.back();
    return false;
  }
  function finishLogin(userId: string) {
    if (cancelled.current) return;
    confirmInlineLogin(request, userId);
    onClose();
  }
  const isSave = action.kind === "bookmark" || action.kind === "save-list";
  return (
    <Modal title={titles[action.kind]} historyKey="moviemoLogin" beforeClose={beforeClose} onClose={onClose}>
      {action.kind === "bookmark" && (
        <p className={styles.purpose}>
          <strong>{action.movie.title}</strong>
          {t("로그인하면 보고 싶은 영화에 담아요.")}
        </p>
      )}
      {action.kind === "save-list" && (
        <p className={styles.purpose}>
          <strong>{action.title}</strong>
          {t("로그인하면 내 리스트에 저장해요.")}
        </p>
      )}
      <LoginForm request={request} onSuccess={finishLogin} submitLabel={isSave ? t("로그인하고 저장하기") : undefined} />
    </Modal>
  );
}
