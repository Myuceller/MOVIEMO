"use client";

import type { User } from "@supabase/supabase-js";
import type { ReactNode } from "react";
import { FriendsTab } from "@/components/social/friends-tab";
import { useCloudArchive } from "@/hooks/use-cloud-archive";
import { useOwnProfile } from "@/hooks/use-own-profile";
import { useSocialSummary } from "@/hooks/use-social-summary";

export { FriendsTabSkeleton } from "@/components/social/friends-tab-skeleton";

export interface WorkspaceMember {
  user: User;
  store: ReturnType<typeof useCloudArchive>;
  account: ReturnType<typeof useOwnProfile>;
  socialSummary: ReturnType<typeof useSocialSummary>;
  FriendsTab: typeof FriendsTab;
}

// 회원 전용 요청과 친구 메뉴를 같은 모듈에 둬서 비회원은 내려받지 않는다.
export function MemberWorkspace({ user, children }: {
  user: User;
  children: (member: WorkspaceMember) => ReactNode;
}) {
  const store = useCloudArchive(user);
  const account = useOwnProfile(user.id);
  const socialSummary = useSocialSummary(user.id);
  return children({ user, store, account, socialSummary, FriendsTab });
}
