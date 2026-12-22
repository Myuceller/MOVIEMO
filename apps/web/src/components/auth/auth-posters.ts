type LoginPosterRating = "ALL" | "12" | "15";

export type AuthPoster = {
  movieId: number;
  title: string;
  koreanRating: LoginPosterRating;
  src: string;
  fallbackSrc: string;
};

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
