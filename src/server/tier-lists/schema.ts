import "server-only";
import { z } from "zod";
import { movie } from "@/server/archive/schema";

export const tierListIdSchema = z.uuid();
export const tierListContentSchema = z.object({
  title: z.string().trim().min(1).max(60),
  visibility: z.enum(["private", "friends", "public"]),
  ranks: z.array(z.object({ id: z.string().min(1).max(80), name: z.string().trim().min(1).max(30) }).strict()).min(1).max(20),
  items: z.array(z.object({ movie, rankId: z.string().nullable() }).strict()),
}).strict().superRefine((content, context) => {
  const rankIds = new Set(content.ranks.map((rank) => rank.id));
  const movieIds = new Set(content.items.map((item) => item.movie.id));
  if (rankIds.size !== content.ranks.length || movieIds.size !== content.items.length || content.items.some((item) => item.rankId !== null && !rankIds.has(item.rankId))) {
    context.addIssue({ code: "custom", message: "영화 또는 등급 구성을 확인해 주세요." });
  }
});
export const tierListWriteSchema = z.object({ content: tierListContentSchema, revision: z.number().int().min(0) }).strict();
export const tierListDeleteSchema = z.object({ revision: z.number().int().min(0) }).strict();
