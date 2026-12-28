import { createHash } from "node:crypto";
import { selectPreviewLists } from "@/lib/list-preview";
import { errorResponse } from "@/server/http/errors";
import { discovery, getViewerId, headers } from "./_shared";

export async function GET(request: Request) {
  try {
    const viewerId = await getViewerId(request);
    const isPreview = new URL(request.url).searchParams.get("view") === "preview";
    const overview = await discovery.overview(viewerId, isPreview ? "preview" : "directory");
    if (isPreview) return Response.json({ lists: selectPreviewLists(overview) }, { headers });

    // 인증과 공개 범위를 다시 확인한 결과가 같을 때만 기존 본문을 재사용한다.
    const body = JSON.stringify(overview);
    const digest = createHash("sha256").update(JSON.stringify(viewerId)).update(body).digest("base64url");
    const etag = `W/"${digest}"`;
    const responseHeaders = { ...headers, ETag: etag };
    if (request.headers.get("If-None-Match") === etag) {
      return new Response(null, { status: 304, headers: responseHeaders });
    }
    return new Response(body, { headers: { ...responseHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return errorResponse(error);
  }
}
