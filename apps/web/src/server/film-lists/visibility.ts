import "server-only";

// 그룹 공유는 친구 여부와 별개지만 '나만 보기'는 기존 공유에서도 제외한다.
export const CAN_SHARE_LIST_WITH_GROUP_SQL = "l.visibility IN ('friends', 'public')";
