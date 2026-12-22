"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { WorkspaceLoading } from "./workspace-skeleton";

const loadWorkspace = () => import("./cloud-workspace");
type WorkspaceModule = Awaited<ReturnType<typeof loadWorkspace>>;

// 저장된 세션이 있는 첫 방문은 React가 화면을 준비하는 동안 인증 모듈도 받는다.
// 세션 확인과 로딩 오류 처리는 useSupabaseUser에서 담당한다.
if (typeof document !== "undefined" && document.querySelector("script[data-saved-session]")) {
  void loadWorkspace().catch(() => undefined);
  void import("@/lib/supabase/client").catch(() => undefined);
}

const SignupCompletion = dynamic(() => import("@/components/auth/signup-completion").then(module => module.SignupCompletion), {
  loading: WorkspaceLoading,
});

export function MoviemoApp() {
  const session = useSupabaseUser({ deferGuestAuth: true });
  const [workspace, setWorkspace] = useState<WorkspaceModule | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);

  // 본문을 받는 동안 기존 메뉴와 포스터를 그대로 유지한다.
  useEffect(() => {
    loadWorkspace().then(setWorkspace, setLoadError);
  }, []);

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

  if (session.pendingSignup) return <SignupCompletion key={session.pendingSignup.session.user.id} {...session.pendingSignup} />;
  if (loadError) throw loadError;
  if (session.loading || !workspace) return <WorkspaceLoading />;
  const { Workspace } = workspace;
  return <Workspace key={session.user?.id} user={session.user} />;
}
