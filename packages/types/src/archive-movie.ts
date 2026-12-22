import type { MovieDetail } from "./movie";

/** The archive can render list results before the separate detail request finishes. */
export interface ArchiveMovie extends Omit<MovieDetail, "poster"> {
  poster: string;
  detailLoaded: boolean;
}
