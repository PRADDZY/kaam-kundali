import { AI_MAX_REQUEST_BYTES, draftRequestSchema } from "@/lib/ai/contracts";
import { suggestDraft } from "@/lib/server/ai";
import {
  HttpError,
  checkOrigin,
  handleApi,
  json,
  limitRequest,
  readJson,
} from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleApi(async () => {
    checkOrigin(request);
    const result = draftRequestSchema.safeParse(
      await readJson(request, AI_MAX_REQUEST_BYTES),
    );
    if (!result.success)
      throw new HttpError(
        400,
        "Confirm photo sharing and choose up to six thumbnails.",
        "AI_INPUT",
      );
    await limitRequest(request, "ai-draft");
    const { images, locale, revision } = result.data;
    return json({
      revision,
      ...(await suggestDraft(images, locale, request.signal)),
    });
  });
}
