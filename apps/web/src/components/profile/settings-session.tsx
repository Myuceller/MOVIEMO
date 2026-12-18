"use client";

import dynamic from "next/dynamic";
import { LoginScreen } from "@/components/auth/login-screen";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { useSupabaseUser } from "@/hooks/use-supabase-user";

const AccountSettings = dynamic(
  () => import("./account-settings").then(module => module.AccountSettings),
  { loading: () => <main id="main"><LoadingIndicator label="설정을 불러오는 중…" /></main> },
);

export function SettingsSession() {
  const { user, loading, error } = useSupabaseUser();
  if (!user) return <LoginScreen checkingSession={loading} error={error} />;
  if (user.is_anonymous) return <LoginScreen error={error} guestId={user.id} />;
  return <AccountSettings key={user.id} user={user} />;
}
