import type { ReactNode } from "react";
import shimmer from "@/components/ui/content-skeleton.module.css";
import avatar from "@/components/profile/user-avatar.module.css";
import styles from "./social-placeholder.module.css";

export function LoadingRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-label={label} aria-busy="true">
      <span className="sr-only">{label}</span>
      <div inert aria-hidden="true">{children}</div>
    </div>
  );
}

// 실제 텍스트의 줄 높이를 유지한 채 가운데만 칠한다.
export function TextPlaceholder({ width }: { width: string }) {
  return (
    <span className={styles.line} style={{ width }}>
      <span className={shimmer.block} />
    </span>
  );
}

export function AvatarPlaceholder({ large = false }: { large?: boolean }) {
  return (
    <span className={`${avatar.avatar} ${styles.avatar}`} data-size={large ? "large" : "small"}>
      <span className={shimmer.block} />
    </span>
  );
}
