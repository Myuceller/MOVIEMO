"use client";

import { useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import Image from "next/image";
import Link from "next/link";
import { authMessage } from "@/lib/supabase/auth-errors";
import { getGuestSessionManager } from "@/lib/supabase/mobile-account";
import type { SocialProvider } from "@/lib/supabase/social-login";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "./auth.module.css";

interface LinkOptionsProps {
  activeAction: string | null;
  error?: string;
  notice: string;
  onLink: (provider: SocialProvider) => void;
  onSignIn: () => void;
}

const providers = [
  { id: "kakao", name: "카카오", icon: "/images/kakao-login-mark.png" },
  { id: "google", name: "Google", icon: "/images/google-sign-in-mark.png" },
] as const;

export function GuestLinkOptions({ activeAction, error, notice, onLink, onSignIn }: LinkOptionsProps) {
  const busy = activeAction !== null;
  return <>
    <h1 className={styles.title}>지금까지 남긴 기록을<br /><em>내 계정에</em> 보관하세요</h1>
    <p className={styles.description}>
      처음 쓰는 Google 계정은 바로 연결돼요. 카카오는 로그인 후 기록을 옮길 계정을 확인해 주세요.
      연동하면 새 기기에서도 같은 계정으로 기록을 찾을 수 있어요.
    </p>
    <div className={styles.form}>
      {providers.map(provider => (
        <button
          key={provider.id}
          className={styles.linkProvider}
          data-provider={provider.id}
          disabled={busy}
          onClick={() => onLink(provider.id)}
          type="button"
        >
          {activeAction === provider.id ? <LoadingIndicator compact size="small" /> :
            <Image src={provider.icon} width={22} height={22} alt="" unoptimized />}
          {provider.name} 계정 연동
        </button>
      ))}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <div className={styles.socialDivider}>이미 SceneLog에 가입했다면</div>
      <button type="button" className={styles.primary} disabled={busy} onClick={onSignIn}>
        기존 계정으로 로그인
      </button>
      {!busy && <Link className={styles.returnLink} href="/app">게스트로 계속 사용하기</Link>}
    </div>
  </>;
}

interface MergeProps {
  guestId: string;
  candidate: Session;
  onCancel: () => void;
}

export function ConfirmArchiveMerge({ guestId, candidate, onCancel }: MergeProps) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsRetry, setNeedsRetry] = useState(false);
  const { user } = candidate;
  const displayName = user.email || user.user_metadata?.full_name || user.user_metadata?.name || "로그인한 계정";

  async function merge() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await getGuestSessionManager().merge(guestId, candidate);
    } catch (error) {
      setNeedsRetry(error instanceof Error && "code" in error && error.code === "merge_pending");
      setError(authMessage(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <>
    <h1 className={styles.title}>게스트 기록을<br /><em>이 계정에</em> 합칠까요?</h1>
    <div className={styles.form}>
      <strong className={styles.mergeAccount}>{String(displayName)}</strong>
      <p className={styles.description}>
        기존 계정의 기록은 유지돼요. 같은 영화의 별점과 감상은 별도 관람으로 남고,
        찜한 영화는 한 번만 표시돼요.
      </p>
      <p className={styles.notice}>
        합친 기록에는 이 계정의 공개 범위가 적용돼요. 공개 계정에서는 다른 사람도 볼 수 있어요.
        한 번 합친 기록은 다시 분리할 수 없어요.
      </p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button className={styles.primary} type="button" disabled={busy} onClick={merge}>
        {busy ? <LoadingIndicator label="기록을 합치는 중…" /> : needsRetry ? "연동 다시 확인하기" : "기록 합치고 로그인"}
      </button>
      {!needsRetry && <button type="button" disabled={busy} onClick={onCancel}>취소</button>}
    </div>
  </>;
}
