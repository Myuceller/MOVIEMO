import { verifyMemberOrGuest } from "@/server/auth/authenticate";
import { curatedLists } from "@/server/film-lists/curated";
import { createDiscoveryRepository } from "@/server/film-lists/discovery";

export const discovery = createDiscoveryRepository(curatedLists);
export const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
export type ListContext = { params: Promise<{ id: string }> };

export async function getViewerId(request: Request) {
  if (!request.headers.has("authorization")) return null;
  return (await verifyMemberOrGuest(request)).id;
}
