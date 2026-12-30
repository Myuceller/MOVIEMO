"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { loginHref } from "@/lib/supabase/auth-return-path";
import styles from "./public.module.css";

export function PublicLoginLink() {
  const { t } = useI18n();
  const { user } = useSupabaseUser({ deferGuestAuth: true });
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const destination = query ? `${pathname}?${query}` : pathname;
  return (
    <Link className={styles.login} prefetch={false} href={user ? "/app#collection" : loginHref(destination)}>
      {user ? t("내 기록") : t("로그인")}{" "}<span aria-hidden="true">↗</span>
    </Link>
  );
}
