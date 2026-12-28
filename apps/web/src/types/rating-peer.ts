import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmLog } from "@/lib/scene-model";

export type RatingPeer = {
  movie: Pick<ArchiveMovie, "id" | "title" | "poster">;
  log: Pick<FilmLog, "id" | "watchedOn" | "review" | "spoiler">;
};
