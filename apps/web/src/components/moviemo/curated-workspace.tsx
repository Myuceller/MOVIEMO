"use client";

import type { DiscoveryListDetail } from "@/types/list-discovery";
import { Workspace } from "./cloud-workspace";
import { ListDiscovery } from "./list-discovery";
import { ListDetail } from "./list-discovery-detail";
import { MoviemoApp } from "./moviemo-app";

// 직접 진입할 때도 기존 목록 화면을 첫 HTML에 렌더링한다.
export function CuratedWorkspace({ list }: { list: DiscoveryListDetail }) {
  const initialWorkspace = { Workspace, entryTab: { ListDiscovery, ListDetail, initialList: list } };
  return <MoviemoApp initialWorkspace={initialWorkspace} />;
}
