import { createTopFilmsHandler, readRemainingTopFilms } from "@/server/archive/top-films";
import { authenticate } from "@/server/auth/authenticate";

export const runtime = "nodejs";
export const GET = createTopFilmsHandler({ authenticate, read: readRemainingTopFilms });
