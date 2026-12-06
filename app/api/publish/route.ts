import { publicationSchema } from "@/lib/domain/publication";
import {
  checkOrigin,
  handleApi,
  HttpError,
  json,
  limitRequest,
  readJson,
} from "@/lib/server/http";
import { ownerState, requireOwner } from "@/lib/server/owner";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";

export function POST(request: Request) {
  return handleApi(async () => {
    checkOrigin(request);
    const owner = await requireOwner(request);
    const input = publicationSchema.safeParse(await readJson(request));
    if (!input.success) {
      throw new HttpError(
        422,
        "Check which photos and project details you approved.",
        "INVALID_MANIFEST",
      );
    }
    await limitRequest(request, "publish");
    return json(ownerState(await store().publish(owner, input.data)));
  });
}
