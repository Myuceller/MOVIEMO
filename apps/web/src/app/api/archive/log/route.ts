import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { createArchiveRepository } from "@/server/archive/repository";
import { createMovieArchiveHandler, createRecordDeleteHandler, createRecordHandler } from "@/server/archive/handlers";

export const runtime = "nodejs";
const repository = createArchiveRepository();
export const GET = createMovieArchiveHandler({ authenticate: authenticateMemberOrGuest, repository });
export const PUT = createRecordHandler({ authenticate: authenticateMemberOrGuest, repository });
export const DELETE = createRecordDeleteHandler({ authenticate: authenticateMemberOrGuest, repository });
