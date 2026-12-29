"use client";

import { useI18n } from "@moviemo/i18n/client";
import { lazy, Suspense, useState } from "react";
import { AccountHeader } from "@/components/layout/account-header";
import type { User } from "@supabase/supabase-js";
import { BookOpen, ChevronRight, UserRound, Settings2 } from "lucide-react";
import { AnalyticsPreferences } from "@/components/analytics/analytics-preferences";
import { LanguagePicker } from "@/components/appearance/language-picker";
import { RegionPicker } from "@/components/appearance/region-picker";
import { AppearancePicker } from "@/components/appearance/appearance-picker";
import { PolicyLinks } from "@/components/policies/policy-links";
import { useOwnProfile } from "@/hooks/use-own-profile";
import { AccountActions } from "./account-actions";
import { AvatarEditorSkeleton } from "./avatar-editor-skeleton";
import { SocialSettings } from "./social-settings";
import { SafetyHistory } from "./safety-history";
import styles from "./account-settings.module.css";

const AvatarEditor = lazy(async () => ({
  default: (await import("./avatar-editor")).AvatarEditor,
}));

export function AccountSettings({ user }: { user: User }) {
  const { t } = useI18n();
  const { profile, loading, error, reload } = useOwnProfile(user.id);
  // 두 요청 모두 프로필 전체를 반환하므로 이전 응답이 최신 편집을 덮지 않도록 순차 저장한다.
  const [saving, setSaving] = useState<"avatar" | "profile" | null>(null);

  return (
    <main id="main" className={styles.page}>
      <AccountHeader title={t("계정 설정")} backHref="/app" />

      <section className={`${styles.card} ${styles.profileSummary}`} aria-label={t("내 프로필")} aria-busy={loading}>
        {(loading || profile) && (
          <Suspense fallback={<AvatarEditorSkeleton email={user.email} />}>
            <AvatarEditor
              profile={profile}
              email={user.email}
              disabled={saving !== null}
              onSavingChange={isSaving => setSaving(isSaving ? "avatar" : null)}
            />
          </Suspense>
        )}
        {error && <div className={styles.retry} role="alert">
          {error}
          <button type="button" onClick={reload}>{t("다시 시도")}</button>
        </div>}
      </section>

      <div className={styles.layout}>
        <section className={styles.card} aria-labelledby="account-heading">
          <h2 id="account-heading" className={styles.cardTitle}>
            <UserRound aria-hidden="true" />{t("프로필 설정")}
          </h2>
          <SocialSettings
            profile={profile}
            loading={loading}
            isSaving={saving === "profile"}
            disabled={saving !== null}
            onSavingChange={isSaving => setSaving(isSaving ? "profile" : null)}
          />
        </section>

        <div className={styles.preferences}>
          <section className={styles.card} aria-labelledby="appearance-heading">
            <h2 id="appearance-heading" className={styles.cardTitle}>
              <Settings2 aria-hidden="true" />{t("화면 모드")}
              <span className={styles.instant}>{t("이 기기에 바로 적용")}</span>
            </h2>
            <AppearancePicker />
            <div className={styles.preferenceRow}>
              <h3>{t("표시 언어")}</h3>
              <LanguagePicker />
            </div>
            <div className={styles.preferenceRow}>
              <h3>{t("국가/지역")}</h3>
              <RegionPicker />
            </div>
          </section>
          <section className={`${styles.card} ${styles.accountMenu}`} aria-label={t("사용법 및 계정 관리")}>
            <a className={styles.row} href="/app?guide=record">
              <BookOpen aria-hidden="true" />{t("사용법 다시 보기")}<ChevronRight aria-hidden="true" />
            </a>
            <SafetyHistory viewerId={user.id} />
            <AnalyticsPreferences variant="settings" />
            <AccountActions user={user} />
          </section>
        </div>
      </div>
      <footer className={styles.footer}><PolicyLinks /></footer>
    </main>
  );
}
