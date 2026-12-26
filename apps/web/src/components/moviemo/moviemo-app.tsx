"use client";

import dynamic from "next/dynamic";
import { startTransition, useEffect, useState } from "react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { readView } from "./workspace-navigation";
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
  loading: () => <WorkspaceLoading />,
});

// 첫 프레임이 표시되기 전에 캐릭터가 새 DOM으로 교체되지 않게 한다.
// 탭이 숨겨지면 프레임 콜백이 멈추므로 화면 표시를 기다리지 않는다.
function waitForDiscoveryPaint(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    function finish() {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", finish);
      signal.removeEventListener("abort", finish);
      resolve();
    }

    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(finish);
    });
    document.addEventListener("visibilitychange", finish);
    signal.addEventListener("abort", finish);
  });
}

export function MoviemoApp() {
  const session = useSupabaseUser({ deferGuestAuth: true });
  const [workspace, setWorkspace] = useState<WorkspaceModule | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);

  useEffect(() => {
    const workspaceModule = loadWorkspace();
    if (document.hidden || readView() !== "discover") {
      workspaceModule.then(setWorkspace, setLoadError);
      return;
    }

    // 본문 다운로드와 첫 화면 그리기를 겹치고 탭 이동과 세션 변경을 우선한다.
    const controller = new AbortController();
    Promise.all([workspaceModule, waitForDiscoveryPaint(controller.signal)]).then(([module]) => {
      if (!controller.signal.aborted) startTransition(() => setWorkspace(module));
    }, setLoadError);
    return () => controller.abort();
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
  if (session.loading || !workspace) {
    return <WorkspaceLoading isMember={session.loading ? undefined : !!session.user} />;
  }
  const { Workspace } = workspace;
  return <Workspace key={session.user?.id} user={session.user} />;
}
