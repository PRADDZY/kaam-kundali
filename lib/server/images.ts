import sharp from "sharp";
import { createHash } from "node:crypto";
import { LIMITS } from "@/lib/domain/catalog";
import { HttpError } from "./errors";

export const IMAGE_LIMIT = LIMITS.publicPhotoBytes;
const PUBLIC_IMAGE_MAX_EDGE = 1600;
const formats = new Set(["jpeg", "png", "webp"]);

export type SanitizedImage = {
  bytes: Buffer;
  width: number;
  height: number;
  digest: string;
};

export async function sanitizeImage(source: Buffer): Promise<SanitizedImage> {
  if (source.length > IMAGE_LIMIT)
    throw new HttpError(
      413,
      "This photo is too large to publish.",
      "PHOTO_SIZE",
    );
  try {
    const image = sharp(source, {
      limitInputPixels: LIMITS.decodedPixels,
      failOn: "warning",
    });
    const { format, pages } = await image.metadata();
    if (!format || !formats.has(format) || (pages ?? 1) > 1) {
      throw new HttpError(
        415,
        "Choose a single-frame JPEG, PNG or WebP photo.",
        "PHOTO_FORMAT",
      );
    }
    const { data: bytes, info } = await image
      .rotate()
      .resize({
        width: PUBLIC_IMAGE_MAX_EDGE,
        height: PUBLIC_IMAGE_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 78 })
      .toBuffer({ resolveWithObject: true });
    if (bytes.length > IMAGE_LIMIT)
      throw new HttpError(
        413,
        "This photo is too large to publish.",
        "PHOTO_SIZE",
      );
    return {
      bytes,
      width: info.width,
      height: info.height,
      digest: createHash("sha256").update(bytes).digest("hex"),
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(
      422,
      "This photo could not be read or exceeds the supported dimensions.",
      "PHOTO_DECODE",
    );
  }
}
