import { createDiscoveryHandler, readDiscoveryOverview } from "@/server/archive/discovery";
import { authenticateArchive } from "@/server/auth/authenticate";

export const runtime = "nodejs";
export const GET = createDiscoveryHandler({ authenticate: authenticateArchive, read: readDiscoveryOverview });
