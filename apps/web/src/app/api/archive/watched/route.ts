import { authenticateArchive } from "@/server/auth/authenticate";
import { createWatchedPageHandler, createWatchedPageReader } from "@/server/archive/watched-page";

export const runtime = "nodejs";
export const GET = createWatchedPageHandler(authenticateArchive, createWatchedPageReader());
