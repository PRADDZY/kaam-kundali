import sharp from "sharp";
import { LIMITS } from "@/lib/domain/catalog";
import { AI_MAX_THUMBNAIL_BYTES } from "./contracts";

export async function prepareAiImage(dataUrl: string) {
  const match =
    /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match || match[2].length % 4 !== 0)
    throw new Error("Could not read this photo.");

  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > AI_MAX_THUMBNAIL_BYTES)
    throw new Error("The thumbnail is too large.");

  try {
    const decoder = sharp(bytes, {
      limitInputPixels: LIMITS.decodedPixels,
      failOn: "error",
    });
    const metadata = await decoder.metadata();
    if (metadata.format !== match[1])
      throw new Error("Unexpected image format.");
    const jpeg = await decoder
      .autoOrient()
      .resize({
        width: 640,
        height: 640,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "white" })
      .jpeg({ quality: 74 })
      .toBuffer();
    if (jpeg.length > AI_MAX_THUMBNAIL_BYTES)
      throw new Error("The thumbnail is too large.");
    return { data: jpeg.toString("base64"), mimeType: "image/jpeg" };
  } catch {
    throw new Error("Could not read this photo.");
  }
}
