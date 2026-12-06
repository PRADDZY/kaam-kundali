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
    await limitRequest(request, "withdraw");
    return json(
      ownerState(await store().withdraw(owner, expectedStateRevision)),
    );
  });
}
