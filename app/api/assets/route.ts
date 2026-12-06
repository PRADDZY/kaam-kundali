import {
  checkOrigin,
  handleApi,
  HttpError,
  json,
  limitRequest,
  readBytes,
} from "@/lib/server/http";
import { IMAGE_LIMIT, sanitizeImage } from "@/lib/server/images";
import { ownerNotFound } from "@/lib/server/errors";
import { requireOwner } from "@/lib/server/owner";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const maxDuration = 30;

export function POST(request: Request) {
  return handleApi(async () => {
    checkOrigin(request);
    const owner = await requireOwner(request);
    if (owner.status === "deleting") throw ownerNotFound();
    const mime = request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (!mime || !["image/jpeg", "image/png", "image/webp"].includes(mime)) {
      throw new HttpError(
        415,
        "Choose a JPEG, PNG or WebP photo.",
        "PHOTO_FORMAT",
      );
    }
    await limitRequest(request, "asset");
    const image = await sanitizeImage(await readBytes(request, IMAGE_LIMIT));
    return json({ assetId: await store().stageAsset(owner.id, image) }, 201);
  });
}
