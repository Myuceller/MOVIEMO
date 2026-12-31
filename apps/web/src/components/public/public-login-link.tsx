"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import styles from "./public.module.css";

export function PublicLoginLink() {
  const { t } = useI18n();
  const { user } = useSupabaseUser({ deferGuestAuth: true });
  return (
    <Link className={styles.login} prefetch={false} href={user ? "/app#collection" : "/login"}>
      {user ? t("내 기록") : t("로그인")}{" "}<span aria-hidden="true">↗</span>
    </Link>
  );
}
