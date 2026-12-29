import type { Translator } from "@moviemo/i18n";

export type RecordHintStep = "start" | "search" | "rate" | "save";

export function getRecordHintContent(step: RecordHintStep, t: Translator, rating?: number | null) {
  switch (step) {
    case "start":
      return {
        number: 1,
        icon: "clapper",
        title: t("내 컬렉션에"),
        accent: t("쏙!"),
        detail: t("최근에 본 영화를 기록해 볼까요?\n‘{button}’를 눌러 주세요.", { button: t("영화 기록하기") }),
      };
    case "search":
      return {
        number: 2,
        icon: "clapper",
        title: t("어떤 영화를"),
        accent: t("봤나요?"),
        detail: t("이곳에 영화 제목을 입력하고\n검색 결과에서 본 영화를 골라 주세요."),
      };
    case "rate":
      return {
        number: 3,
        icon: "stars",
        title: t("내 마음만큼"),
        accent: t("별점을!"),
        detail: t("별을 누르거나 좌우로 드래그해 보세요.\n0.1점씩 세밀하게 매길 수 있어요."),
      };
    case "save":
      return {
        number: 4,
        icon: "ticket",
        title: t("이제"),
        accent: t("저장을 눌러 주세요!"),
        detail: rating == null
          ? t("별점은 나중에 남길 수 있어요.\n이 버튼을 누르면 내 컬렉션에 저장돼요.")
          : t("내가 고른 별점은 {rating}점!\n이 버튼을 누르면 내 컬렉션에 저장돼요.", { rating: rating.toFixed(1) }),
      };
  }
}
