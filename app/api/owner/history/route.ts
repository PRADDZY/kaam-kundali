import { handleApi, json } from "@/lib/server/http";
import { requireOwner } from "@/lib/server/owner";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(async () =>
    json({ versions: await store().ownerHistory(await requireOwner(request)) }),
  );
}
