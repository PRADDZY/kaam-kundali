import { json } from "@/lib/server/http";
import { publicOrigin } from "@/lib/server/runtime";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const commit = process.env.RELEASE_SHA ?? "local";
  let schemaCompatible = false;
  try {
    publicOrigin(new URL(request.url).origin);
    schemaCompatible = await store().checkSchema();
  } catch {
    // Runtime configuration and storage failures both make the release unavailable.
  }
  return json(
    {
      status: schemaCompatible ? "ok" : "unavailable",
      commit,
      schemaCompatible,
    },
    schemaCompatible ? 200 : 503,
  );
}
