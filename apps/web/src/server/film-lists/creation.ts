import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { DatabaseClient } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";

export type CreationRequest = { key: string; hash: string };

export function readCreationRequest(request: Request, content: unknown): CreationRequest | undefined {
  const key = request.headers.get("Idempotency-Key");
  if (key === null) return;
  if (!z.uuid().safeParse(key).success) {
    throw new ApiError(400, "INVALID_CREATION_KEY", "저장 요청 번호를 확인해 주세요.");
  }
  return { key: key.toLowerCase(), hash: createHash("sha256").update(JSON.stringify(content)).digest("hex") };
}

// 기본표를 만든 직후 응답이 끊기면 일반표 생성 경로로 다시 들어올 수 있다.
export async function findCreatedBoard(
  client: DatabaseClient,
  kind: "lists" | "tier-lists",
  ownerId: string,
  creation?: CreationRequest,
) {
  if (!creation) return;
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
    JSON.stringify([kind, ownerId, creation.key]),
  ]);
  const table = kind === "lists" ? "moviemo.film_lists" : "moviemo.tier_lists";
  const { rows: [existing] } = await client.query<{ id: string; creation_hash: string }>(
    `SELECT id, creation_hash FROM ${table} WHERE owner_id = $1 AND creation_key = $2 FOR UPDATE`,
    [ownerId, creation.key],
  );
  if (existing && existing.creation_hash !== creation.hash) {
    throw new ApiError(409, "CREATION_CHANGED", "이전 저장이 완료됐어요. 변경한 내용은 새 사본으로 저장해 주세요.");
  }
  return existing?.id;
}
