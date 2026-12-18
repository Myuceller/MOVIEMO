import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { normalizeGroupPhoto } from "../src/server/groups/photo";
import { ApiError } from "../src/server/http/errors";

test("group photo upload validates images and stores a small square WebP without metadata", async () => {
  const original = await sharp({ create: { width: 600, height: 300, channels: 3, background: "red" } }).png().toBuffer();
  const normalized = await normalizeGroupPhoto(original.toString("base64"));
  const metadata = await sharp(normalized).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 384);
  assert.equal(metadata.height, 384);
  assert.equal(metadata.exif, undefined);
  await assert.rejects(normalizeGroupPhoto(Buffer.from("not an image").toString("base64")), (error: unknown) => error instanceof ApiError && error.status === 400);
  await assert.rejects(normalizeGroupPhoto(Buffer.alloc(3 * 1024 * 1024 + 1).toString("base64")), (error: unknown) => error instanceof ApiError && error.status === 413);
});
