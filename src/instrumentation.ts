export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { registerPostHogLogs } = await import("@/server/observability/posthog-logs");
      registerPostHogLogs();
    } catch {
      // 운영 로그를 초기화하지 못해도 서버는 시작합니다.
    }
  }
}
