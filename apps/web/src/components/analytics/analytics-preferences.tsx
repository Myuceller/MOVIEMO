"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useId, useRef, useState } from "react";
import { ChartNoAxesColumn, ChevronRight, X } from "lucide-react";
import {
  isAnalyticsConfigured,
  postHogConfig,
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
  const { t } = useI18n();
  const enabled = useAnalyticsConsent();
  const processingCountry = postHogConfig?.host === "https://eu.i.posthog.com" ? t("독일") : t("미국");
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
        {variant === "settings" && <ChartNoAxesColumn size={18} aria-hidden="true" />}
        {t("사용 통계 설정")}
        <span className={styles.status} data-enabled={enabled}>{enabled ? t("켜짐") : t("꺼짐")}</span>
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
          <h2 id={titleId}>{t("사용 통계 공유")}{" "}<span>{t("(선택)")}</span></h2>
          <button type="button" aria-label={t("닫기")} onClick={() => dialog.current?.close()}>
            <X size={21} aria-hidden="true" />
          </button>
        </div>
        <div id={descriptionId}>
          <p>
            {t("동의하면 서비스 개선을 위해 화면과 기능을 사용할 때 이용 내역, 시각, 기기 유형과 임시 ID를 PostHog의")}{" "}{processingCountry} {" "}{t("서버로 암호화해 보내요. 클릭 위치와 화면 크기는 공개 소개 페이지에서만 보내요.")}
          </p>
          <p>
            {t("접속 IP가 함께 저장될 수 있어요. 사용 이벤트는 1년, 클릭 분포는 90일간 보관해요. 이메일, 이름, 계정 ID, 검색어, 별점, 감상평은 보내지 않고 화면도 녹화하지 않아요. 거절해도 무비모를 사용할 수 있고 이 브라우저에서 언제든 철회할 수 있어요.")}
          </p>
          <a className={styles.privacyLink} href="/privacy#analytics" target="_blank" rel="noopener noreferrer">
            {t("국외 이전과 보관 기간 보기 (새 창)")}
          </a>
        </div>
        {saveFailed && (
          <p role="alert">{t("설정을 저장하지 못했어요. 브라우저의 사이트 데이터 저장 권한을 확인해 주세요.")}</p>
        )}
        <div className={styles.actions}>
          <button type="button" onClick={() => saveConsent(false)}>
            {enabled ? t("동의 철회") : t("동의 안 함")}
          </button>
          <button type="button" onClick={() => saveConsent(true)}>
            {enabled ? t("동의 유지") : t("통계·국외 이전 동의")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
