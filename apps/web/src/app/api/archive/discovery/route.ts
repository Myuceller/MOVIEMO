import { createDiscoveryHandler, readDiscoveryOverview } from "@/server/archive/discovery";
import { authenticateMemberOrGuest as authenticate } from "@/server/auth/authenticate";

export const runtime = "nodejs";
export const GET = createDiscoveryHandler({ authenticate, read: readDiscoveryOverview });
