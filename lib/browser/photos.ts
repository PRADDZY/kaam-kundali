import { LIMITS } from "@/lib/domain/catalog";
import { AI_MAX_THUMBNAIL_BYTES, AI_THUMBNAIL_EDGE } from "@/lib/ai/limits";
import type { DraftPhoto } from "./draft";

const supportedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const PUBLIC_DERIVATIVE_EDGE = 1200;

export type PhotoError =
  "fileFormat" | "fileSize" | "fileRead" | "fileCount" | "selectionSize";
type ImportResult = {
  photos: DraftPhoto[];
  problems: { name: string; error: PhotoError }[];
};

function signatureMatches(header: Uint8Array) {
  const jpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
    (byte, index) => header[index] === byte,
  );
  const webp =
    new TextDecoder().decode(header.slice(0, 4)) === "RIFF" &&
    new TextDecoder().decode(header.slice(8, 12)) === "WEBP";
  return jpeg || png || webp;
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Photo encoding failed"));
    reader.readAsDataURL(blob);
  });
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Photo encoding failed")),
      "image/jpeg",
      quality,
    );
  });
}

async function resize(source: Blob, maxDimension: number, maxBytes: number) {
  const bitmap = await createImageBitmap(source, {
    imageOrientation: "from-image",
  });
  const canvas = document.createElement("canvas");
  try {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas unavailable");
    let dimension = maxDimension;
    let quality = 0.83;
    for (let pass = 0; pass < 5; pass += 1) {
      const scale = Math.min(
        dimension / Math.max(bitmap.width, bitmap.height),
        1,
      );
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const derivative = await toJpeg(canvas, quality);
      if (derivative.size <= maxBytes) return derivative;
      dimension = Math.floor(dimension * 0.77);
      quality -= 0.07;
    }
    throw new Error("Photo derivative exceeded size limit");
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 1;
  }
}

async function sourceDate(file: File) {
  try {
    const { parse } = await import("exifr");
    const result = await parse(file, {
      pick: ["DateTimeOriginal"],
      reviveValues: false,
      translateValues: false,
      gps: false,
      exif: true,
    });
    if (typeof result?.DateTimeOriginal !== "string") return undefined;
    const raw = /^(\d{4}):(\d{2}):(\d{2})/.exec(result.DateTimeOriginal);
    if (!raw) return undefined;
    const date = [raw[1], raw[2], raw[3]].join("-");
    const parsed = new Date(date);
    return !Number.isNaN(parsed.valueOf()) &&
      parsed.toISOString().startsWith(date)
      ? date
      : undefined;
  } catch {
    return undefined;
  }
}

export async function importPhotos(
  files: File[],
  existingCount: number,
  signal?: AbortSignal,
  readSourceDate = true,
): Promise<ImportResult> {
  const result: ImportResult = { photos: [], problems: [] };
  let selectionBytes = 0;
  for (const file of files) {
    if (signal?.aborted) break;
    let error: PhotoError | undefined;
    if (
      !supportedTypes.has(file.type) &&
      !(file.type === "" && /\.(?:jpe?g|png|webp)$/i.test(file.name))
    ) {
      error = "fileFormat";
    } else if (file.size > LIMITS.originalBytes) {
      error = "fileSize";
    } else if (result.photos.length + existingCount >= LIMITS.selectedFiles) {
      error = "fileCount";
    } else if (file.size + selectionBytes > LIMITS.selectionBytes) {
      error = "selectionSize";
    } else {
      try {
        if (
          !signatureMatches(
            new Uint8Array(await file.slice(0, 12).arrayBuffer()),
          )
        ) {
          error = "fileFormat";
        } else {
          selectionBytes += file.size;
          const derivative = await resize(
            file,
            PUBLIC_DERIVATIVE_EDGE,
            LIMITS.publicPhotoBytes,
          );
          const sha256 = Array.from(
            new Uint8Array(
              await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
            ),
          )
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");
          const [preview, date] = await Promise.all([
            toDataUrl(derivative),
            readSourceDate ? sourceDate(file) : undefined,
          ]);
          if (!signal?.aborted)
            result.photos.push({
              id: crypto.randomUUID(),
              name: file.name,
              sha256,
              preview,
              ...(date ? { date } : {}),
              private: false,
            });
        }
      } catch {
        error = "fileRead";
      }
    }
    if (error) result.problems.push({ name: file.name, error });
  }
  return result;
}

export async function publicationImage(dataUrl: string) {
  if (!/^data:image\/(?:jpeg|webp);base64,/.test(dataUrl))
    throw new Error("Invalid draft photo");
  return (await fetch(dataUrl)).blob();
}

export async function aiImage(photo: DraftPhoto) {
  const blob = await publicationImage(photo.preview);
  return {
    id: photo.id,
    dataUrl: await toDataUrl(
      await resize(blob, AI_THUMBNAIL_EDGE, AI_MAX_THUMBNAIL_BYTES),
    ),
  };
}
