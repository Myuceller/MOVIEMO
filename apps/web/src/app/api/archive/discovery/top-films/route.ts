import { createTopFilmsHandler, readRemainingTopFilms } from "@/server/archive/top-films";
import { authenticateArchive } from "@/server/auth/authenticate";

export const runtime = "nodejs";
export const GET = createTopFilmsHandler({ authenticate: authenticateArchive, read: readRemainingTopFilms });
