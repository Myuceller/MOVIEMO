import type { Session } from "@supabase/supabase-js";

interface WorkspaceAuth {
  loading: boolean;
  session: Session | null;
  sessionFailed?: boolean;
}

export function getWorkspaceAccountAction({ loading, session, sessionFailed }: WorkspaceAuth) {
  if (loading) return "loading";
  if (session) return "profile";
  return sessionFailed ? "retry" : "settings";
}
