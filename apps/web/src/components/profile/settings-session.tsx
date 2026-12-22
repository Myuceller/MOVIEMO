"use client";

import dynamic from "next/dynamic";
import { LoginScreen } from "@/components/auth/login-screen";
import { SignupCompletion } from "@/components/auth/signup-completion";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { useSupabaseUser } from "@/hooks/use-supabase-user";

const AccountSettings = dynamic(
  () => import("./account-settings").then(module => module.AccountSettings),
  { loading: () => <main id="main"><LoadingIndicator label="설정을 불러오는 중…" /></main> },
);

export function SettingsSession() {
  const { user, loading, error, pendingSignup } = useSupabaseUser();
  if (pendingSignup) return <SignupCompletion key={pendingSignup.session.user.id} {...pendingSignup} />;
  if (!user) return <LoginScreen checkingSession={loading} error={error} />;
  return <AccountSettings key={user.id} user={user} />;
}
