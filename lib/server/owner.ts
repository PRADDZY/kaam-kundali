import { randomBytes } from "node:crypto";
import { z } from "zod";
import { digest, HttpError, ownerToken, SESSION_SECONDS } from "./http";
import { store } from "./store";
import type { Owner } from "./types";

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

export function ownerState({ slug, status, version }: Owner) {
  return { slug, status, version };
}

export async function requireOwner(request: Request) {
  const token = ownerToken(request);
  const owner = token && (await store().getOwner(digest(token)));
  if (!owner)
    throw new HttpError(
      404,
      "No portfolio is open on this device.",
      "OWNER_NOT_FOUND",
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
