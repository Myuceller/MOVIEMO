/** Films a group shares outside of polls. */
export const groupMovieCategories = ["recommendation", "watched"] as const;
export type GroupMovieCategory = typeof groupMovieCategories[number];
