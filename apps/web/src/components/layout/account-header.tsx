import { ArrowLeft } from "lucide-react";
import { BackLink } from "./back-link";
import { HomeLogo } from "./home-logo";
import styles from "./account-header.module.css";

interface AccountHeaderProps {
  title: string;
  backHref: "/app" | "/settings";
}

export function AccountHeader({ title, backHref }: AccountHeaderProps) {
  return (
    <header className={styles.heading}>
      <BackLink
        href={backHref}
        className={styles.back}
        label={backHref === "/settings" ? "계정 설정으로 돌아가기" : "무비모로 돌아가기"}
      >
        <ArrowLeft size={21} aria-hidden="true" />
      </BackLink>
      <h1>{title}</h1>
      <HomeLogo className={styles.home} />
    </header>
  );
}
