import type { Session } from "@supabase/supabase-js";

interface WorkspaceAuth {
  loading: boolean;
  session: Session | null;
}

export function getWorkspaceAccountAction({ loading, session }: WorkspaceAuth) {
  if (loading) return "loading";
  return session ? "profile" : "connect";
}
