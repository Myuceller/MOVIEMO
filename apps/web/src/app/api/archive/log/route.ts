import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { createArchiveRepository } from "@/server/archive/repository";
import { createMovieArchiveHandler, createRecordHandler } from "@/server/archive/handlers";

export const runtime = "nodejs";
const repository = createArchiveRepository();
export const GET = createMovieArchiveHandler({ authenticate: authenticateMemberOrGuest, repository });
export const PUT = createRecordHandler({ authenticate: authenticateMemberOrGuest, repository });
