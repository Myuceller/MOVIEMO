import "server-only";
import { ApiError, errorResponse } from "@/server/http/errors";
import type { ArchiveTransfer } from "./merge-repository";

type Authenticate = (request: Request) => Promise<{ id: string; is_anonymous?: boolean }>;

export function createArchiveMergeHandler(dependencies: {
  authenticate: Authenticate;
  authenticateArchive: Authenticate;
  mergeAnonymousArchive: (transfer: ArchiveTransfer) => Promise<void>;
}) {
  return async function mergeArchive(request: Request) {
    try {
      // 두 세션을 독립적으로 검증한다. 본문이나 URL의 사용자 ID는 사용하지 않는다.
      const account = await dependencies.authenticate(request);
      const anonymousRequest = new Request(request.url, {
        headers: { authorization: request.headers.get("x-anonymous-authorization") ?? "" },
      });
      const guest = await dependencies.authenticateArchive(anonymousRequest);
      if (account.is_anonymous !== false || guest.is_anonymous !== true || account.id === guest.id) {
        throw new ApiError(403, "INVALID_MERGE_ACCOUNTS", "익명 계정에서 정식 계정으로만 이전할 수 있습니다.");
      }
      await dependencies.mergeAnonymousArchive({ anonymousUserId: guest.id, accountUserId: account.id });
      return Response.json({ merged: true }, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
