"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { parseGroupLocation, parseProfileLocation } from "@/lib/group-navigation";
import { loginHref } from "@/lib/supabase/auth-return-path";
import styles from "./guest-actions.module.css";

export function GuestFriends({ locationHash }: { locationHash: string }) {
  const { t } = useI18n();
  const friendHash = parseProfileLocation(locationHash) ? locationHash : "#friends";
  const groupHash = parseGroupLocation(locationHash) ? locationHash : "#friends/groups";

  return (
    <section className={styles.friends} aria-labelledby="guest-friends-title">
      <h1 id="guest-friends-title">{t("친구들")}</h1>
      <p>{t("친구들과 취향을 모아보세요.")}</p>
      <div>
        <Link className={styles.action} href={loginHref(`/app${friendHash}`)} prefetch={false}>
          {t("로그인하고 친구 찾기")}
        </Link>
        <Link className={styles.action} href={loginHref(`/app${groupHash}`)} prefetch={false}>
          {t("로그인하고 그룹 참여")}
        </Link>
      </div>
    </section>
  );
}
