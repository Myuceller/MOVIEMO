"use client";

import { useI18n } from "@moviemo/i18n/client";
import { LoginScreen, SessionLoading } from "@/components/auth/login-screen";
import { SignupCompletion } from "@/components/auth/signup-completion";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { AccountSettings } from "./account-settings";

export function SettingsSession() {
  const { t } = useI18n();
  const { user, loading, error, pendingSignup } = useSupabaseUser();
  if (pendingSignup) return <SignupCompletion key={pendingSignup.session.user.id} {...pendingSignup} />;
  if (loading) return <SessionLoading label={t("계정을 확인하는 중…")} />;
  if (!user) return <LoginScreen error={error} />;
  return <AccountSettings key={user.id} user={user} />;
}
