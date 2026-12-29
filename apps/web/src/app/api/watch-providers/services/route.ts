import { getRequestRegion } from "@/server/movies/region";
import { listWatchServices } from "@/server/movies/watch-providers";
import { errorResponse } from "@/server/http/errors";

export async function GET(request?: Request) {
  try {
    const region = getRequestRegion(request);
    const services = await listWatchServices(region);
    return Response.json({ services, region }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
