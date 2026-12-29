"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { Modal } from "@/components/moviemo/ui";
import { changeMemberBlock, reasonLabels, reportContent, type ReportReason, type ReportTarget } from "@/lib/api/member-safety";
import styles from "./safety.module.css";

interface SafetyDialogProps {
  viewerId: string;
  target: ReportTarget;
  label: string;
  onClose: () => void;
  onBlocked?: () => void;
}

export default function SafetyDialog({ viewerId, label, target, onClose, onBlocked }: SafetyDialogProps) {
  const { t } = useI18n();
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [reported, setReported] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (busy || (!confirmBlock && !reason)) return;
    setError("");
    setBusy(true);
    try {
      if (confirmBlock) {
        await changeMemberBlock(viewerId, target.targetUserId, "block");
        onClose();
        onBlocked?.();
      } else if (reason) {
        await reportContent(viewerId, target, reason, details);
        setReported(true);
        setDetails("");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("처리하지 못했어요. 다시 시도해 주세요."));
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={confirmBlock ? t("이 회원을 차단할까요?") : t("신고 및 차단")} onClose={onClose} beforeClose={() => !busy}>
    <div className={styles.panel}>
      <strong>{label}</strong>
      {confirmBlock ? <>
        <p>{t("친구 관계와 대기 중인 두 사람 사이의 요청이 사라져요. 해제해도 자동 복구되지 않아요.")}</p>
        <p>{t("로그인 중에는 서로의 프로필과 기록을 숨겨요. 같은 그룹의 멤버로는 남고, 로그아웃하면 공개 기록은 볼 수 있어요.")}</p>
        <div className={styles.actions}>
          <button disabled={busy} onClick={() => { setConfirmBlock(false); setError(""); }}>{t("취소")}</button>
          <button className={styles.primary} disabled={busy} onClick={submit}>{t("차단하기")}</button>
        </div>
      </> : <>
        {reported ? <p role="status">{t("신고를 접수했어요. 계정 설정에서 처리 상태를 확인할 수 있어요.")}</p> :
          <form className={styles.form} onSubmit={event => { event.preventDefault(); void submit(); }}>
            <label>{t("신고 사유")}
              <select required value={reason} disabled={busy} onChange={event => setReason(event.target.value as ReportReason)}>
                <option value="">{t("사유를 선택해 주세요")}</option>
                {Object.entries(reasonLabels).map(([value, text]) => <option key={value} value={value}>{t(text)}</option>)}
              </select>
            </label>
            <label>{t("추가 설명 (선택)")}
              <textarea data-ph-no-capture maxLength={500} rows={3} value={details} disabled={busy}
                onChange={event => setDetails(event.target.value)} placeholder={t("연락처, 비밀번호 등 개인정보는 적지 마세요.")} />
            </label>
            <p>{t("운영자가 내용을 검토해요. 신고만으로는 회원이 차단되지 않아요.")}</p>
            <button className={styles.primary} disabled={busy || !reason} type="submit">{busy ? t("접수 중…") : t("신고 접수")}</button>
          </form>}
        <div className={styles.actions}>
          <button disabled={busy} onClick={() => { setConfirmBlock(true); setError(""); }}>{t("이 회원 차단")}</button>
          <button disabled={busy} onClick={onClose}>{t("닫기")}</button>
        </div>
      </>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  </Modal>;
}
