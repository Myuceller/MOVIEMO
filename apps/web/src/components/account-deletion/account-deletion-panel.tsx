"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import {
  deleteAccountAndSignOut,
  deletionConfirmation,
  signOutMatchingAccount,
  type AccountDeletionResult,
} from "@/lib/api/account-deletion";
import { loginHref } from "@/lib/supabase/auth-return-path";
import { getSupabaseClient } from "@/lib/supabase/client";
import styles from "./account-deletion-panel.module.css";

const signInHref = loginHref("/account/delete");
type DeletionState =
  | (AccountDeletionResult & { requestedUserId: string })
  | { status: "idle" | "deleting" | "signing_out" };

function DeletionConfirmation({
  user,
  onConfirm,
}: {
  user: User;
  onConfirm: (confirmation: string) => void;
}) {
  const { t } = useI18n();
  const [confirmation, setConfirmation] = useState("");
  const requiredPhrase = t(deletionConfirmation);
  const isConfirmed = requiredPhrase.length > 0 && confirmation === requiredPhrase;
  const account = user.email || t("소셜 계정 · ID 끝 6자리 {suffix}", { suffix: user.id.slice(-6) });

  return (
    <>
      <h2>{t("탈퇴할 계정")}</h2>
      <strong>{account}</strong>
      <label htmlFor="withdrawal-confirmation">
        {t("계속하려면")}{" "}<b>{requiredPhrase}</b>{t("를 띄어쓰기까지 똑같이 입력해 주세요.")}
      </label>
      <input
        id="withdrawal-confirmation"
        autoComplete="off"
        spellCheck={false}
        value={confirmation}
        onChange={event => setConfirmation(event.target.value)}
      />
      <button
        className={styles.danger}
        type="button"
        disabled={!isConfirmed}
        onClick={() => {
          // 현지 확인 문구와 정확히 일치한 경우에만 기존 API의 확인 문구를 보낸다.
          if (isConfirmed) onConfirm(deletionConfirmation);
        }}
      >
        {t("계정과 기록 영구 삭제")}
      </button>
      <BackLink href="/settings" className={styles.cancel}>{t("취소하고 돌아가기")}</BackLink>
    </>
  );
}

export function AccountDeletionPanel() {
  const { t } = useI18n();
  const { user, pendingSignup, loading, error } = useSupabaseUser();
  const account = user ?? pendingSignup?.session.user;
  const [state, setState] = useState<DeletionState>({ status: "idle" });
  const pending = useRef(false);

  async function handleDelete(confirmation: string) {
    if (!account || pending.current) return;
    pending.current = true;
    setState({ status: "deleting" });
    try {
      const result = await deleteAccountAndSignOut(getSupabaseClient().auth, {
        expectedUserId: account.id,
        confirmation,
      });
      setState({ ...result, requestedUserId: account.id });
    } catch {
      setState({ status: "uncertain", requestedUserId: account.id });
    } finally {
      pending.current = false;
    }
  }

  async function handleSignInAgain() {
    if (state.status !== "reauthenticate" || pending.current) return;
    const { requestedUserId } = state;
    pending.current = true;
    setState({ status: "signing_out" });
    const result = await signOutMatchingAccount(getSupabaseClient().auth, requestedUserId);
    if (result === "signed_out") {
      window.location.replace(signInHref);
      return;
    }
    pending.current = false;
    if (result === "account_changed") {
      setState({ status: "account_changed", requestedUserId });
      return;
    }
    setState({
      status: "failed",
      requestedUserId,
      message: t("로그아웃하지 못했어요. 계정 설정에서 다시 시도해 주세요."),
    });
  }

  function renderPanel() {
    if (state.status === "deleted" || state.status === "cleanup_pending") {
      const isComplete = state.status === "deleted";
      return (
        <>
          <h2>{isComplete ? t("회원 탈퇴가 완료됐어요") : t("계정이 삭제됐어요")}</h2>
          {!isComplete && (
            <p>{t("일부 기록이나 사진이 남아 있을 수 있어요. 운영자가 정리를 마칠 때까지 공개 링크가 열릴 수 있어요.")}</p>
          )}
          {state.signOutFailed && <p>{t("이 기기에서 로그아웃을 마치지 못했어요. 브라우저의 무비모 사이트 데이터를 확인해 주세요.")}</p>}
          <Link href="/" className={styles.primary}>{t("무비모 홈으로")}</Link>
        </>
      );
    }
    if (state.status === "uncertain") {
      return <p role="alert">{t("탈퇴 결과를 확인할 수 없어요. 다시 신청하기 전에 계정 문의로 처리 상태를 확인해 주세요.")}</p>;
    }
    if (state.status === "in_progress") {
      return <p>{t("이미 탈퇴를 처리하고 있어요. 계속 기다려도 결과를 확인할 수 없다면 계정 문의를 이용해 주세요.")}</p>;
    }
    if (state.status === "deleting") return <LoadingIndicator label={t("계정과 기록을 삭제하고 있어요…")} />;
    if (state.status === "signing_out") return <LoadingIndicator label={t("로그아웃하고 있어요…")} />;
    if (loading) return <LoadingIndicator label={t("로그인 상태를 확인하고 있어요…")} />;
    if (!account) {
      return (
        <>
          <h2>{t("본인 확인")}</h2>
          <p>{error ? t("지금은 로그인 상태를 확인할 수 없어요.") : t("탈퇴할 계정으로 로그인한 뒤 직접 삭제를 확인해 주세요.")}</p>
          <Link href={signInHref} prefetch={false} className={styles.primary}>{t("로그인하고 계속하기")}</Link>
        </>
      );
    }
    const accountChanged = state.status === "account_changed"
      || ("requestedUserId" in state && state.requestedUserId !== account.id);
    if (!accountChanged && state.status === "reauthenticate") {
      return (
        <>
          <h2>{t("다시 로그인해 주세요")}</h2>
          <p>{t("계정 보호를 위해 로그인 후 15분 안에만 탈퇴할 수 있어요. 다시 로그인하면 이 화면에서 탈퇴를 확인해 주세요.")}</p>
          <button type="button" className={styles.primary} onClick={handleSignInAgain}>
            {t("로그아웃 후 다시 로그인")}
          </button>
        </>
      );
    }
    return (
      <>
        {accountChanged && <p role="alert">{t("로그인 계정이 바뀌었어요. 아래 계정을 다시 확인해 주세요.")}</p>}
        {!accountChanged && state.status === "failed" && <p role="alert">{t(state.message)}</p>}
        <DeletionConfirmation key={account.id} user={account} onConfirm={handleDelete} />
      </>
    );
  }

  return <section className={styles.panel} aria-live="polite">{renderPanel()}</section>;
}
