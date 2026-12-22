"use client";

import dynamic from "next/dynamic";
import { LoginScreen, SessionLoading } from "@/components/auth/login-screen";
import { useSupabaseUser } from "@/hooks/use-supabase-user";

const AccountSettings = dynamic(
  () => import("./account-settings").then(module => module.AccountSettings),
  { loading: () => <SessionLoading label="설정을 불러오는 중…" /> },
);

export function SettingsSession() {
  const { user, loading, error } = useSupabaseUser();
  if (loading) return <SessionLoading label="계정을 확인하는 중…" />;
  if (!user) return <LoginScreen error={error} />;
  return <AccountSettings key={user.id} user={user} />;
}
