import "server-only";
import { z } from "zod";
import { movie } from "@/server/archive/schema";
export const filmListIdSchema = z.uuid();
export const filmListContentSchema = z
  .object({
    title: z.string().trim().min(1).max(60),
    description: z.string().trim().max(500),
    visibility: z.enum(["private", "friends", "public"]),
    items: z.array(z.object({ movie, note: z.string().trim().max(200) }).strict()),
  })
  .strict()
  .refine((value) => new Set(value.items.map((i) => i.movie.id)).size === value.items.length, {
    message: "같은 영화는 한 번만 추가할 수 있어요.",
  });
export const filmListWriteSchema = z
  .object({ content: filmListContentSchema, revision: z.number().int().min(0).max(2147483646) })
  .strict();
export const filmListDeleteSchema = z
  .object({ revision: z.number().int().min(0).max(2147483646) })
  .strict();

const nonnegativeIntegerParam = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative());

export const filmListPosterPageSchema = z.object({
  offset: nonnegativeIntegerParam,
  revision: nonnegativeIntegerParam.pipe(z.number().max(2147483647)),
});
