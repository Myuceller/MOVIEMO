import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import type { MouseEvent } from "react";
import { loginHref, workspaceAuthReturnPath } from "@/lib/supabase/auth-return-path";
import styles from "./workspace-shell.module.css";

interface GuestLoginLinkProps {
  listPath?: string;
  locationHash: string;
  collectionView: string;
  diaryMonth: string;
  onGuestLogin: (sameTab: boolean) => string | null | undefined;
}

export function GuestLoginLink({ listPath, locationHash, collectionView, diaryMonth, onGuestLogin }: GuestLoginLinkProps) {
  const { t } = useI18n();
  const guestLoginHref = loginHref(listPath ?? workspaceAuthReturnPath(locationHash, collectionView, diaryMonth));

  function handleGuestLogin(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    const sameTab = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0);
    const draftReturnPath = onGuestLogin(sameTab);
    if (draftReturnPath === null) {
      event.preventDefault();
      return;
    }
    if (!draftReturnPath) return;

    const destination = loginHref(draftReturnPath);
    if (sameTab) {
      event.preventDefault();
      window.location.assign(destination);
      return;
    }
    // The browser handles modifier and middle clicks using the prepared draft address.
    const link = event.currentTarget;
    link.setAttribute("href", destination);
    window.setTimeout(() => {
      if (link.getAttribute("href") === destination) link.setAttribute("href", guestLoginHref);
    }, 0);
  }

  return (
    <Link
      className={styles.blackButton}
      prefetch={false}
      href={guestLoginHref}
      onClick={handleGuestLogin}
      onAuxClick={handleGuestLogin}
    >
      {t("로그인")}
    </Link>
  );
}
