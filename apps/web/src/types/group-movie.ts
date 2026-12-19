export const groupMovieCategories = ['recommendation', 'watchlist', 'watched'] as const;
export type GroupMovieCategory = typeof groupMovieCategories[number];

export const groupMovieCategoryLabels: Record<GroupMovieCategory, string> = {
  recommendation: '추천 영화',
  watchlist: '같이 볼 영화',
  watched: '함께 본 영화',
};
