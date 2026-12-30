import { createRatingPeersHandler } from "@/server/archive/rating-peers";
import { authenticateMemberOrGuest as authenticate } from "@/server/auth/authenticate";

export const runtime = "nodejs";
export const GET = createRatingPeersHandler(authenticate);
