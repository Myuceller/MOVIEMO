"use client";

import { useI18n } from "@moviemo/i18n/client";
import { BackIcon } from "@/components/ui/back-icon";
import { BackLink } from "./back-link";
import { HomeLogo } from "./home-logo";
import styles from "./account-header.module.css";

interface AccountHeaderProps {
  title: string;
  backHref: "/app" | "/settings";
}

export function AccountHeader({ title, backHref }: AccountHeaderProps) {
  const { t } = useI18n();
  return (
    <header className={styles.heading}>
      <BackLink
        href={backHref}
        className={styles.back}
        label={backHref === "/settings" ? t("계정 설정으로 돌아가기") : t("무비모로 돌아가기")}
      >
        <BackIcon />
      </BackLink>
      <h1>{title}</h1>
      <HomeLogo className={styles.home} />
    </header>
  );
}
