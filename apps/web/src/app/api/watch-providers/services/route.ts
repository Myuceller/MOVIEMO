import { listKoreanWatchServices } from "@/server/movies/watch-providers";
import { errorResponse } from "@/server/http/errors";

export async function GET() {
  try {
    return Response.json({ services: await listKoreanWatchServices() }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
