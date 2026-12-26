"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ShieldCheck } from "lucide-react";
import {
  changeMemberBlock, readBlocks, readReports, reasonLabels, type BlockedMember,
} from "@/lib/api/member-safety";
import accountStyles from "./account-settings.module.css";
import styles from "./safety-history.module.css";

const statuses = { pending: "검토 대기", resolved: "조치 완료", dismissed: "검토 종료" };
const targets = { profile: "프로필", review: "기록", group_post: "그룹 게시물" };

export function SafetyHistory({ viewerId }: { viewerId: string }) {
  const [open, setOpen] = useState(false);
  const [isUnblocking, setIsUnblocking] = useState(false);

  return (
    <section aria-labelledby="safety-heading">
      <button
        id="safety-heading"
        type="button"
        className={accountStyles.row}
        aria-expanded={open}
        aria-controls="safety-history"
        disabled={isUnblocking}
        onClick={() => setOpen(!open)}
      >
        <ShieldCheck aria-hidden="true" />차단한 회원과 내 신고 확인<ChevronDown aria-hidden="true" />
      </button>
      <div id="safety-history" className={styles.history} hidden={!open} key={viewerId}>
        {open && <>
          <BlockedMembers viewerId={viewerId} isUnblocking={isUnblocking} onUnblockingChange={setIsUnblocking} />
          <ReportHistory viewerId={viewerId} />
          <a href="/support#reports">문의 및 이의신청</a>
        </>}
      </div>
    </section>
  );
}

function useSafetyList<T>(viewerId: string, read: (viewerId: string, signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    read(viewerId, signal).then(result => {
      if (!signal.aborted) setData(result);
    }).catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [viewerId, read, attempt]);

  function retry() {
    setFailed(false);
    setAttempt(previous => previous + 1);
  }

  return { data, setData, failed, retry };
}

function BlockedMembers({ viewerId, isUnblocking, onUnblockingChange }: {
  viewerId: string;
  isUnblocking: boolean;
  onUnblockingChange: (pending: boolean) => void;
}) {
  const { data, setData, failed, retry } = useSafetyList(viewerId, readBlocks);
  const [unblockError, setUnblockError] = useState("");

  async function unblock(member: BlockedMember) {
    if (!data || isUnblocking) return;
    onUnblockingChange(true);
    setUnblockError("");
    try {
      await changeMemberBlock(viewerId, member.userId, "unblock");
      setData({ blocks: data.blocks.filter(block => block.userId !== member.userId) });
    } catch {
      setUnblockError("차단을 해제하지 못했어요. 다시 시도해 주세요.");
    } finally {
      onUnblockingChange(false);
    }
  }

  return (
    <div className={styles.list}>
      <h3>차단한 회원</h3>
      {failed && <ListError message="차단한 회원을 불러오지 못했어요." onRetry={retry} />}
      {!data && !failed && <p role="status">차단 목록을 불러오는 중…</p>}
      {unblockError && <p className={accountStyles.error} role="alert">{unblockError}</p>}
      {data?.blocks.length === 0 && <p>차단한 회원이 없어요.</p>}
      {data?.blocks.map(member => (
        <div className={styles.entry} key={member.userId}>
          <span>{member.displayName}</span>
          <button type="button" className={accountStyles.secondary} disabled={isUnblocking} onClick={() => unblock(member)}>
            차단 해제
          </button>
        </div>
      ))}
    </div>
  );
}

function ReportHistory({ viewerId }: { viewerId: string }) {
  const { data, failed, retry } = useSafetyList(viewerId, readReports);

  return (
    <div className={styles.list}>
      <h3>최근 신고 내역 (최대 50건)</h3>
      {failed && <ListError message="신고 내역을 불러오지 못했어요." onRetry={retry} />}
      {!data && !failed && <p role="status">신고 내역을 불러오는 중…</p>}
      {data?.reports.length === 0 && <p>접수한 신고가 없어요.</p>}
      {data?.reports.map(report => (
        <div className={styles.report} key={report.id}>
          <div className={styles.entry}>
            <span>{targets[report.targetType]} · {reasonLabels[report.reason]}</span>
            <strong>{statuses[report.status]}</strong>
          </div>
          <small>{report.createdAt.slice(0, 10)} · 접수 번호 {report.id}</small>
        </div>
      ))}
    </div>
  );
}

function ListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className={styles.entry}>
      <p className={accountStyles.error} role="alert">{message}</p>
      <button type="button" className={accountStyles.secondary} onClick={onRetry}>다시 시도</button>
    </div>
  );
}
