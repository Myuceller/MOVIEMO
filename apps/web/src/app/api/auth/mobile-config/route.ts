import { getSupabaseConfig } from "@/lib/supabase/config";

// 앱은 연결된 웹과 같은 인증 프로젝트를 쓴다. 웹 번들에 이미 공개된 두 값만 전달한다.
export function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const { url, key } = getSupabaseConfig();
    const project = new URL(url);
    if (project.protocol === "https:" && !project.username && !project.password) {
      return Response.json({ url: project.origin, key }, { headers });
    }
  } catch {
    // 프로젝트 설정이나 환경변수 값은 오류 본문에 포함하지 않는다.
  }
  return Response.json({ error: { code: "AUTH_NOT_CONFIGURED" } }, { status: 503, headers });
}
