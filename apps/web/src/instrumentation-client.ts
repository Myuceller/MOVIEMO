// 첫 화면이 이미 그려진 회원만 React 초기화와 인증 코드 다운로드를 겹친다.
// 아직 그리는 중이면 MoviemoApp이 포스터를 표시한 뒤 기존 순서대로 시작한다.
if (document.querySelector("script[data-saved-session]")
  && performance.getEntriesByName("first-contentful-paint", "paint").length > 0) {
  void import("./lib/supabase/client").catch(() => undefined);
}
