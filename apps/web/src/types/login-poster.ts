export type LoginPosterCandidate = {
  movieId: number;
  title: string;
  koreanRating: "ALL" | "12" | "15";
  src: string;
};

export type LoginPosterResponse = {
  posters: LoginPosterCandidate[];
};
