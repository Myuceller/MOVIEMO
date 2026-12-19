import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

type AuthAdmin = Pick<SupabaseClient["auth"]["admin"], "getUserById">;

export async function requireDeletedAuthUser(admin: AuthAdmin, userId: string): Promise<void> {
  const { data, error } = await admin.getUserById(userId);
  if (error?.status === 404 && error.code === "user_not_found") return;
  if (error) throw new Error("Supabase Auth 계정 상태를 확인하지 못했습니다.");
  if (data.user?.id !== userId || !data.user.deleted_at) {
    throw new Error("대상 계정의 탈퇴가 확인되지 않았습니다.");
  }
}
