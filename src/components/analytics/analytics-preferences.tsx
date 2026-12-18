"use client";

import { useId, useRef, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import {
  isAnalyticsConfigured,
  setAnalyticsConsent,
  useAnalyticsConsent,
} from "@/lib/analytics/consent";
import styles from "./analytics-preferences.module.css";

type AnalyticsPreferencesProps = { variant?: "footer" | "settings" };

export function AnalyticsPreferences(props: AnalyticsPreferencesProps) {
  if (!isAnalyticsConfigured) return null;
  return <ConsentControl {...props} />;
}

function ConsentControl({ variant = "footer" }: AnalyticsPreferencesProps) {
  const enabled = useAnalyticsConsent();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [saveFailed, setSaveFailed] = useState(false);

  function saveConsent(allow: boolean) {
    if (!setAnalyticsConsent(allow)) {
      setSaveFailed(true);
      return;
    }
    dialog.current?.close();
  }

  return (
    <div className={`${styles.preferences} ph-no-capture`} data-analytics-preferences>
      <button
        type="button"
        className={styles.trigger}
        data-variant={variant}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        사용 통계 설정
        <span className={styles.status} data-enabled={enabled}>{enabled ? "켜짐" : "꺼짐"}</span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onClose={() => setSaveFailed(false)}
      >
        <div className={styles.heading}>
          <h2 id={titleId}>사용 통계 공유 <span>(선택)</span></h2>
          <button type="button" aria-label="닫기" onClick={() => dialog.current?.close()}>
            <X size={21} aria-hidden="true" />
          </button>
        </div>
        <div id={descriptionId}>
          <p>
            동의하면 서비스 개선을 위해 기능 사용 내역과 기기 유형, 무작위로 만든 임시 ID를
            PostHog에 보내요. 클릭 위치는 공개된 SceneLog 소개 페이지에서만 보내요.
          </p>
          <p>
            이메일, 이름, 계정 ID, 검색어, 별점, 감상평은 보내지 않고 화면도 녹화하지 않아요.
            이 브라우저에서 언제든 설정을 바꿀 수 있어요.
          </p>
        </div>
        {saveFailed && (
          <p role="alert">설정을 저장하지 못했어요. 브라우저의 사이트 데이터 저장 권한을 확인해 주세요.</p>
        )}
        <div className={styles.actions}>
          <button type="button" onClick={() => saveConsent(false)}>
            {enabled ? "동의 철회" : "동의 안 함"}
          </button>
          <button type="button" onClick={() => saveConsent(true)}>
            {enabled ? "동의 유지" : "동의하기"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
