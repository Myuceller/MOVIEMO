import { authenticate } from "@/server/auth/authenticate";
import { createArchiveRepository } from "@/server/archive/repository";
import { createMovieArchiveHandler, createRecordHandler } from "@/server/archive/handlers";

export const runtime = "nodejs";
const repository = createArchiveRepository();
export const GET = createMovieArchiveHandler({ authenticate, repository });
export const PUT = createRecordHandler({ authenticate, repository });
