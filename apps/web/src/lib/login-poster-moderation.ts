// 로그인 화면에 노출하기 부적절한 포스터 이미지 경로만 기록한다.
const excludedPosterPaths = new Set<string>([
  "/qTXUI63I9pbsZbBRvn1gIXIcwKQ.jpg", // 뮤티니: 피와 상처가 강조된 얼굴
  "/2wlzy9T4jsaFAqUtPQNwBj41DYN.jpg", // 아더 마미: 위협적으로 왜곡된 얼굴
]);
const tmdbPosterUrlPrefix = "https://image.tmdb.org/t/p/w500";

export function isExcludedLoginPosterPath(srcOrPath: string) {
  const posterPath = srcOrPath.startsWith(tmdbPosterUrlPrefix)
    ? srcOrPath.slice(tmdbPosterUrlPrefix.length)
    : srcOrPath;
  return excludedPosterPaths.has(posterPath);
}
