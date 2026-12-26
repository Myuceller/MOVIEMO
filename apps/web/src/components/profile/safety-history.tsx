"use client";

import { useEffect, useState } from "react";
import {
  changeMemberBlock, readBlocks, readReports, reasonLabels, type BlockedMember, type ReportSummary,
} from "@/lib/api/member-safety";
import styles from "@/components/social/safety.module.css";

const statuses = { pending: "검토 대기", resolved: "조치 완료", dismissed: "검토 종료" };
const targets = { profile: "프로필", review: "기록", group_post: "그룹 게시물" };

export function SafetyHistory({ viewerId }: { viewerId: string }) {
  const [open, setOpen] = useState(false);
  const [blocks, setBlocks] = useState<BlockedMember[]>();
  const [reports, setReports] = useState<ReportSummary[]>();
  const [changingId, setChangingId] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([readBlocks(viewerId, signal), readReports(viewerId, signal)])
      .then(([members, history]) => {
        if (signal.aborted) return;
        setBlocks(members.blocks);
        setReports(history.reports);
      })
      .catch(() => {
        if (!signal.aborted) setError("목록을 불러오지 못했어요. 닫았다가 다시 열어 주세요.");
      });
    return () => controller.abort();
  }, [open, viewerId]);

  async function unblock(member: BlockedMember) {
    setChangingId(member.userId);
    setError("");
    try {
      await changeMemberBlock(viewerId, member.userId, "unblock");
      setBlocks(current => current?.filter(block => block.userId !== member.userId));
    } catch {
      setError("차단을 해제하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setChangingId("");
    }
  }

  return <div className={styles.history}>
    <button type="button" aria-expanded={open} disabled={!!changingId} onClick={() => {
      setError("");
      setBlocks(undefined);
      setReports(undefined);
      setOpen(!open);
    }}>{open ? "목록 닫기" : "차단한 회원과 내 신고 확인"}</button>
    {open && <>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!blocks && !error && <p role="status">불러오는 중…</p>}
      {blocks && <h3>차단한 회원</h3>}
      {blocks?.length === 0 && <p>차단한 회원이 없어요.</p>}
      {blocks?.map(member => <div className={styles.entry} key={member.userId}>
        <span>{member.displayName}</span>
        <button type="button" disabled={!!changingId} onClick={() => unblock(member)}>차단 해제</button>
      </div>)}
      {reports && <h3>최근 신고 내역 (최대 50건)</h3>}
      {reports?.length === 0 && <p>접수한 신고가 없어요.</p>}
      {reports?.map(report => <div key={report.id}>
        <div className={styles.entry}><span>{targets[report.targetType]} · {reasonLabels[report.reason]}</span>
          <strong>{statuses[report.status]}</strong></div>
        <small>{report.createdAt.slice(0, 10)} · 접수 번호 {report.id}</small>
      </div>)}
      <a href="/support#reports">문의 및 이의신청</a>
    </>}
  </div>;
}
