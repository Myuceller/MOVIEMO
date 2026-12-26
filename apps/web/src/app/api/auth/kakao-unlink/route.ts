import { after } from "next/server";
import { createKakaoUnlinkHandler } from "@/server/auth/kakao-unlink";

export const runtime = "nodejs";
export const POST = createKakaoUnlinkHandler(after);
