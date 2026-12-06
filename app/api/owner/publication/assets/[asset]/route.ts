import { z } from "zod";
import { publicationIdSchema } from "@/lib/domain/publication";
import { handleApi, HttpError, NO_STORE } from "@/lib/server/http";
import { requireOwner } from "@/lib/server/owner";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const revision = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int32().nonnegative());
const assetRequest = z.object({
  asset: publicationIdSchema,
  version: revision,
  stateRevision: revision,
});

export function GET(
  request: Request,
  context: { params: Promise<{ asset: string }> },
) {
  return handleApi(async () => {
    const owner = await requireOwner(request);
    const { asset } = await context.params;
    const query = new URL(request.url).searchParams;
    const input = assetRequest.safeParse({
      asset,
      version: query.get("version"),
      stateRevision: query.get("stateRevision"),
    });
    if (!input.success)
      throw new HttpError(404, "Photo not found.", "PHOTO_NOT_FOUND");
    const image = await store().readOwnerMedia(
      owner,
      input.data.asset,
      input.data,
    );
    if (!image) throw new HttpError(404, "Photo not found.", "PHOTO_NOT_FOUND");
    return new Response(image, {
      headers: {
        ...NO_STORE,
        "content-type": "image/webp",
        "content-length": String(image.size),
        "x-content-type-options": "nosniff",
      },
    });
  });
}
