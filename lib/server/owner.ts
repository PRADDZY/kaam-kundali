import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  digest,
  HttpError,
  ownerToken,
  readJson,
  SESSION_SECONDS,
} from "./http";
import { store } from "./store";
import type { Owner } from "./types";

export const OWNER_REQUEST_MAX_BYTES = 1024;
const LIFECYCLE_REQUEST_MAX_BYTES = 1024;

export const ownerRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create") }),
  z.strictObject({
    action: z.literal("recover"),
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{43}$/),
  }),
]);

const secret = () => randomBytes(32).toString("base64url");
const expiration = () =>
  new Date(Date.now() + SESSION_SECONDS * 1_000).toISOString();

const lifecycleRequest = z.strictObject({
  expectedStateRevision: z.int32().nonnegative(),
});

export async function readExpectedStateRevision(request: Request) {
  const body = lifecycleRequest.safeParse(
    await readJson(request, LIFECYCLE_REQUEST_MAX_BYTES),
  );
  if (!body.success)
    throw new HttpError(
      422,
      "Refresh the portfolio and confirm this action again.",
      "INVALID_STATE_REVISION",
    );
  return body.data.expectedStateRevision;
}

export function ownerState({ slug, status, version, stateRevision }: Owner) {
  return { slug, status, version, stateRevision };
}

export async function requireOwner(
  request: Request,
  { allowMissingContext = false } = {},
) {
  const token = ownerToken(request);
  const owner = token && (await store().getOwner(digest(token)));
  if (!owner)
    throw new HttpError(
      404,
      "No portfolio is open on this device.",
      "OWNER_NOT_FOUND",
    );
  const expected = request.headers.get("x-expected-portfolio-slug");
  if (expected !== owner.slug && !(allowMissingContext && expected === null))
    throw new HttpError(
      409,
      "A different portfolio is open. Reopen the intended portfolio to continue.",
      "OWNER_CONTEXT_CONFLICT",
    );
  return owner;
}

export async function createOwner() {
  const code = secret();
  const token = secret();
  const slug = randomBytes(16).toString("hex");
  const owner = await store().createOwner(
    slug,
    digest(code),
    digest(token),
    expiration(),
  );
  return { owner: { ...ownerState(owner), code }, token };
}

export async function recoverOwner(code: string) {
  const token = secret();
  const owner = await store().recoverOwner(
    digest(code),
    digest(token),
    expiration(),
  );
  if (!owner)
    throw new HttpError(
      404,
      "This recovery code could not be found.",
      "RECOVERY_NOT_FOUND",
    );
  return { owner: ownerState(owner), token };
}
