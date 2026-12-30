// $1은 인증한 열람자, p는 작성자 프로필이다. 차단 여부는 각 조회에서 별도로 검사한다.
export const CAN_VIEW_COLLECTION_SQL = `(p.user_id = $1 OR p.collection_visibility = 'public' OR
  (p.collection_visibility = 'friends' AND EXISTS (SELECT 1 FROM moviemo.friendships access
    WHERE access.status = 'accepted' AND ((access.requester_id = $1 AND access.recipient_id = p.user_id)
      OR (access.recipient_id = $1 AND access.requester_id = p.user_id)))))`;

// 컬렉션을 읽을 수 있는 경우에만 항목별 공개 설정을 적용한다.
export const CAN_VIEW_RATINGS_SQL = "(p.user_id = $1 OR p.share_ratings)";
export const CAN_VIEW_REVIEWS_SQL = "(p.user_id = $1 OR p.share_reviews)";

export function sharedRecordFieldsSql(audience: "social" | "public") {
  // 공개 피드의 $1은 검색 대상 ID다. 이 경로에서는 본인 예외 없이 공개된 항목만 보낸다.
  const showRatings = audience === "public" ? "p.share_ratings" : CAN_VIEW_RATINGS_SQL;
  const showReviews = audience === "public" ? "p.share_reviews" : CAN_VIEW_REVIEWS_SQL;
  return `CASE WHEN ${showRatings} THEN l.rating_tenths / 10.0 END AS rating,
          CASE WHEN ${showReviews} THEN l.review ELSE '' END AS review,
          CASE WHEN ${showReviews} THEN l.spoiler ELSE false END AS spoiler`;
}
