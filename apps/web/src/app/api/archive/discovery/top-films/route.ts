import { createTopFilmsHandler, readRemainingTopFilms } from "@/server/archive/top-films";
import { authenticateMemberOrGuest as authenticate } from "@/server/auth/authenticate";

export const runtime = "nodejs";
export const GET = createTopFilmsHandler({ authenticate, read: readRemainingTopFilms });
