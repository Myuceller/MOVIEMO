"use client";

import dynamic from "next/dynamic";
import { startTransition, useEffect, useState } from "react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { getActionScrollBehavior } from "@/lib/scroll-behavior";
import { hasSavedSession, loadFriendsTab, loadMemberModule, loadWorkspace } from "./workspace-tab-modules";
import { discoveryPosterAttributes, WorkspaceLoading } from "./workspace-skeleton";

type WorkspaceModule = Awaited<ReturnType<typeof loadWorkspace>>;
type MemberModule = Awaited<ReturnType<typeof loadMemberModule>>;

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

function isDiscoveryVisible() {
  return !document.hidden && location.pathname === "/app" && (!location.hash || location.hash === "#discover");
}

function loadWorkspaceCode() {
  if (hasSavedSession) {
    // 인증과 가입 동의 확인 전에는 코드만 요청한다. 회원 요약을 준비할 코드를 본문보다 먼저 받는다.
    void import("@/lib/supabase/client").catch(() => undefined);
    void loadMemberModule().catch(() => undefined);
  }
  return loadWorkspace();
}

// 첫 HTML의 캐릭터가 이미 보이면 React가 메뉴를 연결하는 동안 본문 코드도 받는다.
function preloadPaintedDiscovery() {
  if (typeof document === "undefined" || !isDiscoveryVisible()) return;
  if (!window.PerformanceObserver?.supportedEntryTypes?.includes("element")) return;

  // 버퍼에 남은 이전 표시만 읽는다. 늦게 도착하는 이미지는 아래 기존 대기 경로가 처리한다.
  const observer = new PerformanceObserver(() => {});
  observer.observe({ type: "element", buffered: true });
  const painted = observer.takeRecords().some(isDiscoveryPosterPaint);
  observer.disconnect();
  if (painted) return loadWorkspaceCode().catch(() => undefined);
}

const initialDiscovery = preloadPaintedDiscovery();

export function MoviemoApp({ initialWorkspace }: { initialWorkspace?: WorkspaceModule }) {
  const [canCheckSession, setCanCheckSession] = useState(!!initialWorkspace || !hasSavedSession);
  const session = useSupabaseUser({ deferGuestAuth: true, enabled: canCheckSession });
  const isMember = !!session.user;
  const [workspace, setWorkspace] = useState<WorkspaceModule | null>(initialWorkspace ?? null);
  const [memberModule, setMemberModule] = useState<MemberModule | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);

  useEffect(() => {
    if (!isMember) return;
    // 친구 메뉴와 초대 알림은 로그인 확인 뒤 준비한다. 목록과 프로필은 탭을 열 때 받는다.
    void loadFriendsTab().catch(() => undefined);
    let active = true;
    loadMemberModule().then(
      loadedModule => { if (active) setMemberModule(loadedModule); },
      error => { if (active) setLoadError(error); },
    );
    return () => { active = false; };
  }, [isMember]);

  useEffect(() => {
    if (initialWorkspace) return;
    const controller = new AbortController();

    async function prepareWorkspace() {
      // 리스트 상세 등 다른 해시로 진입하면 첫 HTML에서 포스터가 숨겨진다.
      const showPoster = isDiscoveryVisible();
      const preloaded = showPoster ? initialDiscovery : undefined;
      if (showPoster && !preloaded) await waitForDiscoveryPaint(controller.signal);
      if (controller.signal.aborted) return;

      if (hasSavedSession) setCanCheckSession(true);
      const prepared = preloaded && await preloaded;
      if (controller.signal.aborted) return;
      const workspaceModule = prepared ?? await loadWorkspaceCode();
      if (controller.signal.aborted) return;
      if (showPoster) startTransition(() => setWorkspace(workspaceModule));
      else setWorkspace(workspaceModule);
    }

    void prepareWorkspace().catch(setLoadError);
    return () => controller.abort();
  }, [initialWorkspace]);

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
      main.scrollIntoView({ block: "start", behavior: getActionScrollBehavior() });
    }
    skipLink?.addEventListener("click", skipToWorkspace);
    return () => skipLink?.removeEventListener("click", skipToWorkspace);
  }, []);

  if (session.pendingSignup) return <SignupCompletion key={session.pendingSignup.session.user.id} {...session.pendingSignup} />;
  if (loadError) throw loadError;
  if (session.loading && !initialWorkspace) return <WorkspaceLoading isMember={hasSavedSession} />;
  if (!session.user) {
    if (!workspace) return <WorkspaceLoading isMember={false} />;
    return <workspace.Workspace entryTab={workspace.entryTab} />;
  }

  if (!memberModule) return <WorkspaceLoading isMember />;
  const { MemberWorkspace } = memberModule;
  // 회원 요약은 본문과 병렬로 받되, 인증이 끝날 때 기존 로딩 화면과 메뉴 포커스를 유지한다.
  return (
    <>
      {!workspace && <WorkspaceLoading isMember />}
      <MemberWorkspace key={session.user.id} user={session.user}>
        {member => workspace && <workspace.Workspace member={member} entryTab={workspace.entryTab} />}
      </MemberWorkspace>
    </>
  );
}
