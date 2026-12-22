"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { useCloudArchive } from "@/hooks/use-cloud-archive";
import type { User } from "@supabase/supabase-js";
import { WorkspaceLoading } from "./workspace-skeleton";
import { SignupCompletion } from "@/components/auth/signup-completion";

const CloudWorkspace = dynamic(() => import("./cloud-workspace").then(module => module.CloudWorkspace), { loading: WorkspaceLoading, ssr: false });
const GuestWorkspace = dynamic(() => import("./cloud-workspace").then(module => module.GuestWorkspace), { loading: WorkspaceLoading });

function AuthenticatedWorkspace({ user }: { user: User }) {
  const store = useCloudArchive(user);
  return <CloudWorkspace user={user} store={store} />;
}

export function MoviemoApp() {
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

  // Keep the workspace shell steady until the session identifies the visitor.
  if (session.loading) return <WorkspaceLoading />;
  if (session.pendingSignup) return <SignupCompletion key={session.pendingSignup.session.user.id} {...session.pendingSignup} />;
  return session.user
    ? <AuthenticatedWorkspace key={session.user.id} user={session.user} />
    : <GuestWorkspace />;
}
