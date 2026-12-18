import { isFriendsLocation } from "./group-navigation";

export function getWorkspaceArchiveMode(url: URL): "none" | "overview" | "full" {
  if (url.searchParams.has("movie")) return "full";
  if (isFriendsLocation(url.hash)) return "none";
  if (!url.hash || url.hash === "#discover") return "overview";
  return "full";
}

// 검색에서 연 기록 화면과 이전 홈 화면은 별도 WebView다. 기록 내용은 각 화면에서 직접 조회한다.
export function openArchiveRevisionChannel(userId: string, onChange: (revision: number) => void) {
  if (typeof BroadcastChannel === "undefined") return null;
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(`scenelog:archive:${userId}`);
  } catch {
    return null;
  }
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const revision = event.data;
    if (typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0) {
      onChange(revision);
    }
  };
  return {
    publish(revision: number) {
      try {
        channel.postMessage(revision);
      } catch {
        // WebView 종료 중 알림 실패가 이미 완료된 저장의 결과를 바꾸면 안 된다.
      }
    },
    close: () => channel.close(),
  };
}
