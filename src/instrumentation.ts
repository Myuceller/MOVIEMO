export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { emitPostHogLog, shutdownPostHogLogs } = await import("@/server/observability/posthog-logs");
    emitPostHogLog("info", "scenelog server started", { runtime: "nodejs" });

    // 종료 시에만 남은 로그를 전송합니다.
    const shutdown = () => { void shutdownPostHogLogs(); };
    process.once("SIGTERM", shutdown);
  }
}
