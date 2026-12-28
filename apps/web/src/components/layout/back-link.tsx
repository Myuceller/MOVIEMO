"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

interface BackLinkProps {
  href: "/app" | "/settings" | "/films" | "/community";
  className?: string;
  label?: string;
  children: ReactNode;
}

interface BrowserNavigation {
  currentEntry: NavigationHistoryEntry | null;
  entries(): NavigationHistoryEntry[];
}

function canReturnToPreviousPage(fallback: BackLinkProps["href"]) {
  // 새 탭, 외부 사이트, 방문 기록을 확인할 수 없는 브라우저에서는 명시한 링크를 쓴다.
  const { navigation } = window as Window & { navigation?: BrowserNavigation };
  if (!navigation?.currentEntry) return false;
  const previous = navigation.entries()[navigation.currentEntry.index - 1];
  if (!previous?.url) return false;
  const { origin, pathname } = new URL(previous.url);
  if (origin !== window.location.origin) return false;
  if (pathname === fallback) return true;

  // 영화는 검색 결과, 공개 기록, 회원별 기록에서 열 수 있다.
  return fallback === "/films" && (pathname === "/community" || pathname.startsWith("/people/"));
}

export function BackLink({ href, className, label, children }: BackLinkProps) {
  const router = useRouter();
  return (
    <Link
      href={href}
      prefetch={false}
      replace
      className={className}
      aria-label={label}
      onNavigate={event => {
        if (canReturnToPreviousPage(href)) {
          event.preventDefault();
          router.back();
        }
      }}
    >
      {children}
    </Link>
  );
}
