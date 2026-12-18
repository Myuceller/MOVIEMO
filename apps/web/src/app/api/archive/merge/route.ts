import { authenticate, authenticateArchive } from "@/server/auth/authenticate";
import { createArchiveMergeHandler } from "@/server/archive/merge-handler";
import { createArchiveMerger } from "@/server/archive/merge-repository";

export const runtime = "nodejs";
export const POST = createArchiveMergeHandler({
  authenticate,
  authenticateArchive,
  mergeAnonymousArchive: createArchiveMerger(),
});
