import { getClientLocale } from "@moviemo/i18n/store";
import type { Movie, SocialProfile } from "@moviemo/types";
import { requestJson } from "./native-api";

export interface Person {
  id: number;
  name: string;
  photo: string | null;
  department: string;
  knownFor: string[];
}

export interface SearchGroup<T> {
  items: T[];
  total: number | null;
  page: number;
  hasNext: boolean;
  error?: string;
}

export interface SearchResponse {
  movies: SearchGroup<Movie> | null;
  people: SearchGroup<Person> | null;
  users: SearchGroup<SocialProfile> | null;
}

export type SearchCategory = "all" | "movie" | "person" | "user";

export function searchMembersAndMovies(
  origin: string, token: string, query: string, category: SearchCategory, page: number, signal: AbortSignal,
) {
  const params = new URLSearchParams({ q: query, category, page: String(page) });
  if (getClientLocale() === "en") params.set("language", "en");
  return requestJson<SearchResponse>(origin, "/api/search?" + params, token, { signal });
}

export function fetchFilmography(origin: string, id: number, signal: AbortSignal) {
  type Film = Movie & { character: string };
  const languageQuery = getClientLocale() === "en" ? "?language=en" : "";
  return requestJson<{ data: { movies: Film[] } }>(origin, "/api/people/" + id + languageQuery, undefined, { signal });
}
