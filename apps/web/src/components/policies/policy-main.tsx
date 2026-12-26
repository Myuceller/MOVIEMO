import type { ReactNode } from "react";
import { policyFontUrl } from "@/lib/policy-font";
import "@/app/policy-font.css";
import styles from "./policy-main.module.css";

export function PolicyMain({ className, children }: { className: string; children: ReactNode }) {
  return (
    <main id="main" className={`${styles.policy} ${className}`}>
      <link rel="preload" href={policyFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
      {children}
    </main>
  );
}
