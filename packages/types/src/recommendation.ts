import type { Movie } from "./movie";

export interface GenreMovies {
  genre: string;
  movies: Movie[];
}

export const crewRoles = ["director", "writer", "composer", "cinematographer"] as const;
export type CrewRole = (typeof crewRoles)[number];

/** The other films one person made in the same role as on the film being followed. */
export interface CrewWorks {
  role: CrewRole;
  person: { id: number; name: string };
  movies: Movie[];
}
