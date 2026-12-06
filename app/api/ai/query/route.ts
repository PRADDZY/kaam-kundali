import { AI_MAX_REQUEST_BYTES, queryRequestSchema } from "@/lib/ai/contracts";
import { suggestQuery } from "@/lib/server/ai";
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
    const result = queryRequestSchema.safeParse(
      await readJson(request, AI_MAX_REQUEST_BYTES),
    );
    if (!result.success)
      throw new HttpError(
        400,
        "Confirm photo sharing and choose one thumbnail.",
        "AI_INPUT",
      );
    await limitRequest(request, "ai-query");
    const { image, locale } = result.data;
    return json(await suggestQuery(image, locale, request.signal));
  });
}
