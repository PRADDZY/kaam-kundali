import { publicationIdSchema } from "@/lib/domain/publication";
import { handleApi, HttpError, NO_STORE } from "@/lib/server/http";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(
  _request: Request,
  context: { params: Promise<{ slug: string; asset: string }> },
) {
  return handleApi(async () => {
    const { slug, asset } = await context.params;
    const id = publicationIdSchema.safeParse(asset);
    if (!/^[a-z0-9-]{1,64}$/.test(slug) || !id.success) {
      throw new HttpError(404, "Photo not found.", "PHOTO_NOT_FOUND");
    }
    const image = await store().readMedia(slug, id.data);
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
