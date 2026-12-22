import "server-only";
import { z } from "zod";
import { movie } from "@/server/archive/schema";
import { groupMovieCategories } from "@/types/group-movie";
const groupIdSchema = z.uuid();
const pollIdSchema = z.uuid();
const groupUserIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/);
const watcherIdsSchema = z
  .array(groupUserIdSchema)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length);
export const groupActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create"),
      name: z.string().trim().min(1).max(60),
      photoBase64: z.base64().max(4_194_304).optional(),
      invitees: z
        .array(groupUserIdSchema)
        .max(100)
        .refine((ids) => new Set(ids).size === ids.length),
    })
    .strict(),
  z
    .object({
      action: z.literal("invite"),
      groupId: groupIdSchema,
      invitees: z
        .array(groupUserIdSchema)
        .min(1)
        .max(100)
        .refine((ids) => new Set(ids).size === ids.length),
    })
    .strict(),
  z.object({ action: z.literal("setPersonalPhoto"), groupId: groupIdSchema, photoBase64: z.base64().max(4_194_304).nullable() }).strict(),
  z.object({ action: z.enum(["accept", "decline"]), groupId: groupIdSchema }).strict(),
  z
    .object({
      action: z.literal("movie"),
      groupId: groupIdSchema,
      movie,
      note: z.string().trim().max(200),
      category: z.enum(groupMovieCategories).default("recommendation"),
      watcherIds: watcherIdsSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("list"),
      groupId: groupIdSchema,
      listId: z.uuid(),
      note: z.string().trim().max(200),
    })
    .strict(),
  z
    .object({ action: z.literal("removeShare"), groupId: groupIdSchema, shareId: z.uuid() })
    .strict(),
  z
    .object({
      action: z.literal("setShareWatchers"),
      groupId: groupIdSchema,
      shareId: z.uuid(),
      expectedWatcherIds: watcherIdsSchema,
      watcherIds: watcherIdsSchema,
    })
    .strict(),
  z.object({
    action: z.literal("removeSelfFromWatchers"),
    groupId: groupIdSchema,
    shareId: z.uuid(),
  }).strict(),
  z
    .object({ action: z.literal("removeMember"), groupId: groupIdSchema, memberId: groupUserIdSchema })
    .strict(),
  z.object({ action: z.literal("leaveGroup"), groupId: groupIdSchema }).strict(),
  z
    .object({
      action: z.literal("createPoll"),
      groupId: groupIdSchema,
      title: z.string().trim().min(1).max(60),
      closesAt: z.iso.datetime({ offset: true }).nullable(),
      allowsMultiple: z.boolean(),
      isAnonymous: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      action: z.literal("addPollCandidate"),
      groupId: groupIdSchema,
      pollId: pollIdSchema,
      movie,
    })
    .strict(),
  z
    .object({
      action: z.literal("removePollCandidate"),
      groupId: groupIdSchema,
      pollId: pollIdSchema,
      candidateId: z.uuid(),
    })
    .strict(),
  z
    .object({
      action: z.literal("savePollVotes"),
      groupId: groupIdSchema,
      pollId: pollIdSchema,
      candidateIds: z
        .array(z.uuid())
        .max(100)
        .refine((ids) => new Set(ids).size === ids.length),
    })
    .strict(),
  z
    .object({
      action: z.enum(["closePoll", "deletePoll"]),
      groupId: groupIdSchema,
      pollId: pollIdSchema,
    })
    .strict(),
  z.object({
    action: z.literal("markPollWatched"),
    groupId: groupIdSchema,
    pollId: pollIdSchema,
    watcherIds: watcherIdsSchema.optional(),
  }).strict(),
  z
    .object({
      action: z.literal("decidePoll"),
      groupId: groupIdSchema,
      pollId: pollIdSchema,
      candidateId: z.uuid().nullable(),
    })
    .strict(),
]);
