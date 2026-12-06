import { json } from "@/lib/server/http";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const commit = process.env.RELEASE_SHA ?? "local";
  const schemaCompatible = await store()
    .checkSchema()
    .catch(() => false);
  return json(
    {
      status: schemaCompatible ? "ok" : "unavailable",
      commit,
      schemaCompatible,
    },
    schemaCompatible ? 200 : 503,
  );
}
