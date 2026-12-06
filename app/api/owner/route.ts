import {
  checkOrigin,
  handleApi,
  HttpError,
  json,
  limitRequest,
  ownerCookie,
  readJson,
} from "@/lib/server/http";
import {
  createOwner,
  OWNER_REQUEST_MAX_BYTES,
  ownerRequest,
  ownerState,
  recoverOwner,
  requireOwner,
} from "@/lib/server/owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(async () =>
    json(
      ownerState(await requireOwner(request, { allowMissingContext: true })),
    ),
  );
}

export function POST(request: Request) {
  return handleApi(async () => {
    checkOrigin(request);
    const result = ownerRequest.safeParse(
      await readJson(request, OWNER_REQUEST_MAX_BYTES),
    );
    if (!result.success)
      throw new HttpError(
        400,
        "Enter the complete recovery code or create a portfolio.",
        "OWNER_REQUEST",
      );
    await limitRequest(request, result.data.action);
    const { owner, token } =
      result.data.action === "create"
        ? await createOwner()
        : await recoverOwner(result.data.code);
    return json(owner, result.data.action === "create" ? 201 : 200, {
      "set-cookie": ownerCookie(token),
    });
  });
}
