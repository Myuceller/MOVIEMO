"use client";
import { useEffect } from "react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { safeAuthReturnPath } from "@/lib/supabase/auth-return-path";
import { LoginScreen } from "./login-screen";

export function LoginPage() {
  const session = useSupabaseUser();
  useEffect(() => {
    if (!session.user) return;
    location.replace(safeAuthReturnPath(new URLSearchParams(location.search).get("next")));
  }, [session.user]);
  return <LoginScreen error={session.error} />;
}
