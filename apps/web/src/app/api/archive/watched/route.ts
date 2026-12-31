import { authenticateMemberOrGuest as authenticate } from "@/server/auth/authenticate";
import { createWatchedPageHandler, createWatchedPageReader } from "@/server/archive/watched-page";

export const runtime = "nodejs";
export const GET = createWatchedPageHandler(authenticate, createWatchedPageReader());
