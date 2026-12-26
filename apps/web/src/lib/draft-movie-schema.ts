import { z } from "zod";

export const draftMovieSchema = z.object({
  id: z.string(),
  title: z.string(),
  originalTitle: z.string(),
  year: z.number().nullable(),
  genres: z.array(z.string()),
  rating: z.number().nullable(),
  poster: z.string(),
  description: z.string(),
  source: z.enum(["tmdb", "sample"]),
  director: z.string().nullable(),
  runtime: z.number().nullable(),
  detailLoaded: z.boolean(),
}).passthrough();
