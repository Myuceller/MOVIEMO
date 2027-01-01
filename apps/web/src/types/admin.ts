export type Period = 7 | 30 | 90;
export type UserFilter = "all" | "members" | "guests" | "empty" | "restricted" | "reported";
export type UserOrder = "newest" | "records" | "recent";
export interface AchievementAudience {
  id: string;
  mode: "holders" | "equipped" | "recent";
  period: Period;
}

export const pageSize = 12;

export interface ProfileRow {
  id: string;
  name: string;
  guest: boolean;
  joined: string;
  records: number;
  reviews: number;
  latest: string | null;
  restricted: boolean;
  pending: number;
}

export interface Users {
  total: number;
  items: ProfileRow[];
}

export interface UserDetail {
  profile: ProfileRow;
  title: string;
  unlocked: number;
  saved: number;
  uniqueMovies: number;
  reports: { id: string; type: string; reason: string; created: string }[];
  restrictions: { id: string; expires: string }[];
}

export interface Day {
  date: string;
  joined: number;
  writers: number;
  records: number;
  reviews: number;
}
export interface Ranking {
  name: string;
  count: number;
}
export interface Overview {
  profiles: number;
  guests: number;
  reported: number;
  restricted: number;
  previous: Pick<Day, "joined" | "records" | "writers" | "reviews"> & { average: number | null };
  writers: number;
  rated: number;
  average: number | null;
  days: Day[];
  recent: Pick<ProfileRow, "id" | "name" | "guest" | "joined">[];
  movies: Ranking[];
  genres: Ranking[];
  ratings: Ranking[];
}

export interface TitleStats {
  profiles: number;
  titles: { id: string; holders: number; equipped: number; recent: number }[];
}
