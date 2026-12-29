import { readJsonBody } from "@/server/archive/schema";
import { verifyMemberOrGuest } from "@/server/auth/authenticate";
import { ApiError, errorResponse } from "@/server/http/errors";
import { listOwnReports, reportSchema, submitReport } from "@/server/moderation/reports";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

export async function GET(request: Request) {
  try {
    const actor = await verifyMemberOrGuest(request);
    const reports = await listOwnReports(actor.id);
    return Response.json({ reports }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await verifyMemberOrGuest(request);
    const report = await readJsonBody(request, reportSchema, 4096);
    const { id, created } = await submitReport(actor, report);
    return Response.json({ id }, { status: created ? 201 : 200, headers });
  } catch (error) {
    if (error instanceof ApiError && error.code === "INVALID_ARCHIVE") {
      return errorResponse(new ApiError(400, "INVALID_REPORT", "신고 대상과 내용을 확인해 주세요."));
    }
    return errorResponse(error);
  }
}
