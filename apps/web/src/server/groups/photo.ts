import "server-only";
import sharp from "sharp";
import { ApiError } from "@/server/http/errors";

export const MAX_GROUP_PHOTO_BYTES = 3 * 1024 * 1024;

export async function normalizeGroupPhoto(encodedPhoto: string): Promise<Buffer> {
  try {
    const imageBytes = Buffer.from(encodedPhoto, "base64");
    if (!imageBytes.length || imageBytes.length > MAX_GROUP_PHOTO_BYTES) {
      throw new ApiError(413, "PHOTO_SIZE", "3MB 이하의 사진을 선택해 주세요.");
    }
    const image = sharp(imageBytes, { limitInputPixels: 20_000_000 });
    const metadata = await image.metadata();
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format) || (metadata.pages ?? 1) > 1) {
      throw new ApiError(415, "PHOTO_FORMAT", "JPG, PNG, WebP 형식의 정지 사진을 선택해 주세요.");
    }
    const normalizedPhoto = await image.rotate().resize(384, 384, { fit: "cover" }).webp({ quality: 78 }).toBuffer();
    if (normalizedPhoto.length > 400_000) {
      throw new ApiError(413, "PHOTO_SIZE", "사진을 저장할 수 없어요. 다른 사진을 선택해 주세요.");
    }
    return normalizedPhoto;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "PHOTO_INVALID", "사진을 읽지 못했어요. 다른 사진을 선택해 주세요.");
  }
}
