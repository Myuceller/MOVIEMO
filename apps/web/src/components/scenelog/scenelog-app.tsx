"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import Link from "next/link";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { useCloudArchive } from "@/hooks/use-cloud-archive";
import type { User } from "@supabase/supabase-js";

function PublicLoading() {
  return <main id="main" style={{ padding: "64px 24px", maxWidth: 1200, margin: "auto" }}>
    <Link href="/">SceneLog</Link><h1>오늘은 어떤 영화를 만날까요?</h1>
    <p>영화와 공개 기록은 로그인 없이 볼 수 있어요.</p>
    <Link href="/films">영화 목록 보기 →</Link>
  </main>;
}

const CloudWorkspace = dynamic(() => import("./cloud-workspace").then(module => module.CloudWorkspace), { loading: PublicLoading, ssr: false });
const GuestWorkspace = dynamic(() => import("./cloud-workspace").then(module => module.GuestWorkspace), { loading: PublicLoading });

function AuthenticatedWorkspace({ user }: { user: User }) {
  const store = useCloudArchive(user);
  return <CloudWorkspace user={user} store={store} />;
}

export function SceneLogApp() {
  const session = useSupabaseUser();

  useEffect(() => {
    // Here the fragment selects a workspace view. Skip to its main landmark
    // without replacing the selected view with the global skip link's #main.
    const skipLink = document.querySelector<HTMLAnchorElement>('a.skip-link[href="#main"]');
    function skipToWorkspace(event: MouseEvent) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const main = document.getElementById("main");
      if (!main) return;
      event.preventDefault();
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
      main.scrollIntoView({ block: "start" });
    }
    skipLink?.addEventListener("click", skipToWorkspace);
    return () => skipLink?.removeEventListener("click", skipToWorkspace);
  }, []);

  // Public reads are independent of session initialization. Only the personal
  // archive is mounted after an authenticated user is available.
  return session.user
    ? <AuthenticatedWorkspace key={session.user.id} user={session.user} />
    : <GuestWorkspace checkingSession={session.loading} />;
}
