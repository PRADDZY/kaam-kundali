import sample from "../../public/demo/manifest.json";
import { suggestionSchema, type Suggestion } from "./contracts";

export const DEMO_IMAGE_URL = "/demo/carpentry-02.webp";

export async function loadDemoPhotos(signal?: AbortSignal): Promise<File[]> {
  const files: File[] = [];
  for (const { url, filename } of sample.files) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("The sample photos could not be loaded.");
    const blob = await response.blob();
    files.push(
      new File([blob], filename, { type: "image/webp", lastModified: 0 }),
    );
  }
  return files;
}

export function replayDemo(
  hashes: readonly string[],
  ids?: readonly string[],
): Suggestion[] | null {
  if (
    hashes.length !== sample.files.length ||
    (ids && ids.length !== hashes.length)
  )
    return null;
  if (sample.files.some(({ sha256 }, index) => sha256 !== hashes[index]))
    return null;
  if (ids && new Set(ids).size !== ids.length) return null;

  return sample.replay.map((photo, index) =>
    suggestionSchema.parse({ ...photo, id: ids?.[index] ?? photo.id }),
  );
}
