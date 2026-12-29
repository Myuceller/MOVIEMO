"use client";

import type { User } from "@supabase/supabase-js";
import type { ReactNode } from "react";
import { useCloudArchive } from "@/hooks/use-cloud-archive";
import { useOwnProfile } from "@/hooks/use-own-profile";
import { useSocialSummary } from "@/hooks/use-social-summary";

export interface WorkspaceMember {
  user: User;
  store: ReturnType<typeof useCloudArchive>;
  account: ReturnType<typeof useOwnProfile>;
  socialSummary: ReturnType<typeof useSocialSummary>;
}

// 회원 데이터는 현재 탭의 화면 코드를 기다리지 않고 인증 직후부터 조회한다.
export function MemberWorkspace({ user, children }: {
  user: User;
  children: (member: WorkspaceMember) => ReactNode;
}) {
  const store = useCloudArchive(user);
  const account = useOwnProfile(user.id);
  const socialSummary = useSocialSummary(user.id);
  return children({ user, store, account, socialSummary });
}
