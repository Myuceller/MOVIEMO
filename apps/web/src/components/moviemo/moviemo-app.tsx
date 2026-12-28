"use client";

import dynamic from "next/dynamic";
import { startTransition, useEffect, useState } from "react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { loadMemberModule, loadWorkspace } from "./workspace-tab-modules";
import { discoveryPosterAttributes, WorkspaceLoading } from "./workspace-skeleton";

type WorkspaceModule = Awaited<ReturnType<typeof loadWorkspace>>;
type MemberModule = Awaited<ReturnType<typeof loadMemberModule>>;

const hasSavedSession = typeof document !== "undefined" && !!document.querySelector("script[data-saved-session]");

const SignupCompletion = dynamic(() => import("@/components/auth/signup-completion").then(module => module.SignupCompletion), {
  loading: () => <WorkspaceLoading />,
});

// 이미지가 늦거나 뷰포트 밖에 있어도 본문을 계속 기다리게 하지 않는다.
const MAX_POSTER_WAIT_MS = 100;

function isDiscoveryPosterPaint(entry: PerformanceEntry) {
  return "identifier" in entry && entry.identifier === discoveryPosterAttributes.elementtiming;
}

// 안내 문구보다 늦게 그려질 수 있는 포스터가 표시된 뒤 본문으로 교체한다.
function waitForDiscoveryPaint(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    let frame: number | undefined;
    let observer: PerformanceObserver | undefined;
    const timeout = window.setTimeout(finish, MAX_POSTER_WAIT_MS);

    function finish() {
      window.clearTimeout(timeout);
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", finish);
      window.removeEventListener("hashchange", finish);
      signal.removeEventListener("abort", finish);
      resolve();
    }

    document.addEventListener("visibilitychange", finish);
    window.addEventListener("hashchange", finish);
    signal.addEventListener("abort", finish);

    if (window.PerformanceObserver?.supportedEntryTypes?.includes("element")) {
      observer = new PerformanceObserver(list => {
        if (list.getEntries().some(isDiscoveryPosterPaint)) finish();
      });
      observer.observe({ type: "element", buffered: true });
      // React 실행 전에 이미 그려졌다면 다음 알림을 기다리지 않는다.
      if (observer.takeRecords().some(isDiscoveryPosterPaint)) finish();
      return;
    }

    // 요소 표시 시점을 알 수 없는 브라우저는 기존처럼 그릴 기회를 한 번 준다.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(finish);
    });
  });
}

export function MoviemoApp() {
  const [canCheckSession, setCanCheckSession] = useState(!hasSavedSession);
  const session = useSupabaseUser({ deferGuestAuth: true, enabled: canCheckSession });
  const isMember = !!session.user;
  const [workspace, setWorkspace] = useState<WorkspaceModule | null>(null);
  const [memberModule, setMemberModule] = useState<MemberModule | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);

  useEffect(() => {
    if (!isMember) return;
    let active = true;
    loadMemberModule().then(
      loadedModule => { if (active) setMemberModule(loadedModule); },
      error => { if (active) setLoadError(error); },
    );
    return () => { active = false; };
  }, [isMember]);

  useEffect(() => {
    const controller = new AbortController();

    async function prepareWorkspace() {
      // 리스트 상세 등 다른 해시로 진입하면 첫 HTML에서 포스터가 숨겨진다.
      const showPoster = !document.hidden && (!location.hash || location.hash === "#discover");
      if (showPoster) await waitForDiscoveryPaint(controller.signal);
      if (controller.signal.aborted) return;

      if (hasSavedSession) {
        // 세션 힌트로는 코드만 미리 받는다. 개인 기록은 인증과 가입 동의 확인 후 조회한다.
        void import("@/lib/supabase/client").catch(() => undefined);
        void loadMemberModule().catch(() => undefined);
        setCanCheckSession(true);
      }
      const workspaceModule = await loadWorkspace({ hasSavedSession });
      if (controller.signal.aborted) return;
      if (showPoster) startTransition(() => setWorkspace(workspaceModule));
      else setWorkspace(workspaceModule);
    }

    void prepareWorkspace().catch(setLoadError);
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
  if (session.loading) return <WorkspaceLoading isMember={hasSavedSession} />;
  if (!session.user) {
    if (!workspace) return <WorkspaceLoading isMember={false} />;
    return <workspace.Workspace entryTab={workspace.entryTab} />;
  }

  if (!memberModule) return <WorkspaceLoading isMember />;
  const { MemberWorkspace } = memberModule;
  // 같은 회원의 조회 상태를 유지한 채 로딩 화면만 실제 본문으로 교체한다.
  return (
    <MemberWorkspace key={session.user.id} user={session.user}>
      {member => workspace
        ? <workspace.Workspace member={member} entryTab={workspace.entryTab} />
        : <WorkspaceLoading isMember />}
    </MemberWorkspace>
  );
}
