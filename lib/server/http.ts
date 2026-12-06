import { createHash, createHmac } from "node:crypto";
import { isIP } from "node:net";
import { HttpError } from "./errors";
import { isLoopback } from "./runtime";
import { consumeRateWindow } from "./store";

export { HttpError };
export const cookieName = "kaam_owner";
export const SESSION_SECONDS = 60 * 60 * 24 * 30;
export const NO_STORE = { "cache-control": "private, no-store, max-age=0" };
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function ownerToken(request: Request) {
  const value = request.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)kaam_owner=([^;]+)/)?.[1];
  return value && TOKEN_SHAPE.test(value) ? value : null;
}

export function ownerCookie(value: string, age = SESSION_SECONDS) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${cookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure}`;
}

export function checkOrigin(request: Request) {
  const configured = process.env.APP_ORIGIN;
  const actual = request.headers.get("origin");
  const development =
    process.env.NODE_ENV !== "production" && !process.env.VERCEL;
  const requestOrigin = new URL(request.url).origin;
  const expected = configured
    ? new URL(configured).origin
    : development && isLoopback(requestOrigin)
      ? requestOrigin
      : null;

  if (
    !expected ||
    expected !== actual ||
    (!development && !expected.startsWith("https://"))
  ) {
    throw new HttpError(
      403,
      "Open the portfolio workspace to continue.",
      "ORIGIN",
    );
  }
}

export async function readBytes(
  request: Request,
  maximum: number,
): Promise<Buffer> {
  const announced = request.headers.get("content-length");
  if (
    announced !== null &&
    (!/^\d+$/.test(announced) || Number(announced) > maximum)
  ) {
    throw new HttpError(413, "This request is too large.", "TOO_LARGE");
  }
  const reader = request.body?.getReader();
  if (!reader)
    throw new HttpError(400, "This request has no content.", "EMPTY_BODY");

  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        void reader.cancel().catch(() => {});
        throw new HttpError(413, "This request is too large.", "TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

export async function readJson(
  request: Request,
  maximum = 64 * 1024,
): Promise<unknown> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    throw new HttpError(415, "Send a JSON request.", "CONTENT_TYPE");
  }
  const bytes = await readBytes(request, maximum);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new HttpError(400, "This request could not be read.", "INVALID_JSON");
  }
}

const quotas = {
  create: [12, 8, 120],
  recover: [12, 8, 200],
  asset: [100, 60, 1200],
  publish: [24, 12, 200],
  withdraw: [32, 16, 320],
  delete: [16, 8, 160],
  "ai-draft": [24, 16, 160],
  "ai-query": [16, 12, 160],
} as const;

export async function limitRequest(
  request: Request,
  operation: keyof typeof quotas,
) {
  const forwarded =
    process.env.VERCEL === "1"
      ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim()
      : undefined;
  const ip = forwarded && isIP(forwarded) ? forwarded : "default";
  const secret = process.env.SUPABASE_SECRET_KEY;
  const hashedIp = secret
    ? createHmac("sha256", secret).update(`ip:${ip}`).digest("hex")
    : "default";
  const session = ownerToken(request);
  const [ipLimit, sessionLimit, globalLimit] = quotas[operation];
  if (
    !(await consumeRateWindow(
      operation,
      hashedIp,
      session ? digest(session) : null,
      ipLimit,
      sessionLimit,
      globalLimit,
    ))
  ) {
    throw new HttpError(
      429,
      "Please wait a few minutes before trying again.",
      "RATE_LIMIT",
    );
  }
}

export function json(body: unknown, status = 200, extra?: HeadersInit) {
  const headers = new Headers(NO_STORE);
  new Headers(extra).forEach((value, name) => headers.set(name, value));
  return Response.json(body, { status, headers });
}

export async function handleApi(action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof HttpError)
      return json({ error: error.message, code: error.code }, error.status);
    return json(
      {
        error: "This service is temporarily unavailable. Please try again.",
        code: "UNAVAILABLE",
      },
      503,
    );
  }
}
