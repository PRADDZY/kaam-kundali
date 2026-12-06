import { checkOrigin, handleApi, json, limitRequest } from "@/lib/server/http";
import {
  ownerState,
  readExpectedStateRevision,
  requireOwner,
} from "@/lib/server/owner";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";

export function POST(request: Request) {
  return handleApi(async () => {
    checkOrigin(request);
    const owner = await requireOwner(request);
    const expectedStateRevision = await readExpectedStateRevision(request);
    await limitRequest(request, "delete");
    const result = await store().deletePortfolio(owner, expectedStateRevision);
    return result.deleted
      ? json({ deleted: true })
      : json({ deletionPending: true, ...ownerState(result.owner) }, 202);
  });
}
