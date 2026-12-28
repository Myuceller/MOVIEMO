export type LoginPosterCandidate = {
  movieId: number;
  title: string;
  koreanRating: "ALL" | "12" | "15";
  src: string;
};

export type LoginPosterResponse = {
  posters: LoginPosterCandidate[];
};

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

export type AuthPoster = LoginPosterCandidate & {
  fallbackSrc: string;
};

export const loginPosterSize = { width: 160, height: 240, sizes: "(min-width:900px) 14vw, 112px" };

const localPoster = {
  interstellar: "/images/interstellar.jpg",
  pastLives: "/images/past-lives.jpg",
  perfectDays: "/images/perfect-days.jpg",
  whiplash: "/images/whiplash.jpg",
  laLaLand: "/images/lalaland-backdrop.jpg",
};

// 2026-12-22 TMDB의 국내 개봉 등급과 아래 포스터 경로를 직접 확인했다.
// 로그인 장식용으로 검토한 포스터만 사용하고, 19세 이상·등급 미확인 작품은 추가하지 않는다.
export const loginPosters: readonly AuthPoster[] = [
  {
    movieId: 157336,
    title: "인터스텔라",
    koreanRating: "12",
    src: localPoster.interstellar,
    fallbackSrc: localPoster.interstellar,
  },
  {
    movieId: 354912,
    title: "코코",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/pQu93NuwR90AaCULzglVD5Ge4Ml.jpg",
    fallbackSrc: localPoster.pastLives,
  },
  {
    movieId: 331482,
    title: "작은 아씨들",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/2kfDJEwZ7Rxo3yz5v6rJlwqtY0W.jpg",
    fallbackSrc: localPoster.perfectDays,
  },
  {
    movieId: 1084244,
    title: "토이 스토리 5",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/AqrJx3nVVMlKWXGaPIH32GzjEJA.jpg",
    fallbackSrc: localPoster.whiplash,
  },
  {
    movieId: 976893,
    title: "퍼펙트 데이즈",
    koreanRating: "12",
    src: localPoster.perfectDays,
    fallbackSrc: localPoster.perfectDays,
  },
  {
    movieId: 313369,
    title: "라라랜드",
    koreanRating: "12",
    src: "https://image.tmdb.org/t/p/w500/ad9ndytwOckyShSc0A6tx1rZRkW.jpg",
    fallbackSrc: localPoster.laLaLand,
  },
  {
    movieId: 687163,
    title: "프로젝트 헤일메리",
    koreanRating: "12",
    src: "https://image.tmdb.org/t/p/w500/94PWwAT8MYL5i5SVplngTryLATS.jpg",
    fallbackSrc: localPoster.interstellar,
  },
  {
    movieId: 2062,
    title: "라따뚜이",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/zFah4LNeWw68y7RRGi20CQlGByY.jpg",
    fallbackSrc: localPoster.whiplash,
  },
  {
    movieId: 361743,
    title: "탑건: 매버릭",
    koreanRating: "12",
    src: "https://image.tmdb.org/t/p/w500/jeqXUwNilvNqNXqAHsdwm5pEfae.jpg",
    fallbackSrc: localPoster.perfectDays,
  },
  {
    movieId: 381284,
    title: "히든 피겨스",
    koreanRating: "12",
    src: "https://image.tmdb.org/t/p/w500/wZPcpIyZx43nXEgrc9NvQUyoxtr.jpg",
    fallbackSrc: localPoster.pastLives,
  },
  {
    movieId: 666277,
    title: "패스트 라이브즈",
    koreanRating: "12",
    src: localPoster.pastLives,
    fallbackSrc: localPoster.pastLives,
  },
  {
    movieId: 4935,
    title: "하울의 움직이는 성",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/xiz6TiSduvR1U3VLfWVlBEdT9fO.jpg",
    fallbackSrc: localPoster.whiplash,
  },
  {
    movieId: 286217,
    title: "마션",
    koreanRating: "12",
    src: "https://image.tmdb.org/t/p/w500/uH8q40cjMAjrRHyPJMbQwAIJATb.jpg",
    fallbackSrc: localPoster.interstellar,
  },
  {
    movieId: 1022789,
    title: "인사이드 아웃 2",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/x2BHx02jMbvpKjMvbf8XxJkYwHJ.jpg",
    fallbackSrc: localPoster.perfectDays,
  },
  {
    movieId: 116745,
    title: "월터의 상상은 현실이 된다",
    koreanRating: "12",
    src: "https://image.tmdb.org/t/p/w500/88J7DQ0Yn6MIqXaAiTgjyErzPnh.jpg",
    fallbackSrc: localPoster.laLaLand,
  },
  {
    movieId: 936075,
    title: "마이클",
    koreanRating: "12",
    src: "https://image.tmdb.org/t/p/w500/piMZqtd0gGS7OgkhDwiQ7vVViBQ.jpg",
    fallbackSrc: localPoster.whiplash,
  },
  {
    movieId: 129,
    title: "센과 치히로의 행방불명",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/u1L4qxIu5sC2P082uMHYt7Ifvnj.jpg",
    fallbackSrc: localPoster.perfectDays,
  },
  {
    movieId: 244786,
    title: "위플래쉬",
    koreanRating: "15",
    src: localPoster.whiplash,
    fallbackSrc: localPoster.whiplash,
  },
  {
    movieId: 346648,
    title: "패딩턴 2",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/pNhRayaQXxCDAb4h4Yx1m0qxSsF.jpg",
    fallbackSrc: localPoster.pastLives,
  },
  {
    movieId: 10681,
    title: "월·E",
    koreanRating: "ALL",
    src: "https://image.tmdb.org/t/p/w500/skTzymk67FfQSfGvwp4JSAqje4Z.jpg",
    fallbackSrc: localPoster.interstellar,
  },
];

const confirmationMovieIds = new Set([976893, 313369, 157336, 666277, 244786]);
export const confirmationPosters = loginPosters.filter(poster => confirmationMovieIds.has(poster.movieId));

export const postersPerColumn = 5;
// 모바일 첫 줄에서 위가 거의 잘리지 않는 두 열은 API 응답 후에도 로컬 포스터를 유지한다.
const fixedPosterIndexes = [0, 2 * postersPerColumn];
const fixedPosters = fixedPosterIndexes.map(index => loginPosters[index]);

const minimumReviewedPosterCount = 4;
const fallbackSources = Object.values(localPoster);
// 그랜드 부다페스트 호텔은 19세 관람 등급 이력이 확인되어 제외한다.
const previouslyRestrictedMovieIds = new Set([120467]);

function isSafeLivePosterCandidate(candidate: unknown): candidate is LoginPosterCandidate {
  if (typeof candidate !== "object" || candidate === null) return false;

  const poster = candidate as Partial<LoginPosterCandidate>;
  return (
    typeof poster.movieId === "number" && Number.isSafeInteger(poster.movieId) &&
    poster.movieId > 0 && !previouslyRestrictedMovieIds.has(poster.movieId) &&
    typeof poster.title === "string" && poster.title.trim().length > 0 &&
    (poster.koreanRating === "ALL" || poster.koreanRating === "12" || poster.koreanRating === "15") &&
    typeof poster.src === "string" &&
    /^https:\/\/image\.tmdb\.org\/t\/p\/w500\/[a-zA-Z0-9]+\.jpg$/.test(poster.src) &&
    !isExcludedLoginPosterPath(poster.src)
  );
}

function readLivePosterCandidates(response: unknown): LoginPosterCandidate[] {
  if (typeof response !== "object" || response === null || !("posters" in response)) return [];
  if (!Array.isArray(response.posters)) return [];
  return response.posters.filter(isSafeLivePosterCandidate);
}

function shufflePosters<Poster>(posters: readonly Poster[], random: () => number): Poster[] {
  const shuffled = [...posters];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export function selectLoginPosters(response: unknown, random: () => number = Math.random): AuthPoster[] {
  const selectedPosters = [...fixedPosters];
  const livePosterLimit = loginPosters.length - minimumReviewedPosterCount;

  function hasSelectedPoster(candidate: LoginPosterCandidate) {
    return selectedPosters.some(poster => poster.movieId === candidate.movieId || poster.src === candidate.src);
  }

  for (const candidate of shufflePosters(readLivePosterCandidates(response), random)) {
    if (selectedPosters.length - fixedPosters.length >= livePosterLimit) break;
    if (hasSelectedPoster(candidate)) continue;

    // 검토한 포스터 경로가 다른 영화의 ID로 섞여 오면 원래 영화 정보만 사용한다.
    const reviewedPoster = loginPosters.find(poster => poster.src === candidate.src);
    if (reviewedPoster && reviewedPoster.movieId !== candidate.movieId) continue;

    const knownMovie = loginPosters.find(poster => poster.movieId === candidate.movieId);
    selectedPosters.push({
      movieId: candidate.movieId,
      title: candidate.title,
      koreanRating: candidate.koreanRating,
      src: candidate.src,
      fallbackSrc: knownMovie?.fallbackSrc ?? fallbackSources[selectedPosters.length % fallbackSources.length],
    });
  }

  for (const poster of shufflePosters(loginPosters, random)) {
    if (selectedPosters.length >= loginPosters.length) break;
    if (!hasSelectedPoster(poster)) selectedPosters.push(poster);
  }

  const wall = shufflePosters(selectedPosters.slice(fixedPosters.length), random);
  for (const index of fixedPosterIndexes) {
    wall.splice(index, 0, loginPosters[index]);
  }
  return wall;
}
