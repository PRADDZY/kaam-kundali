import { HttpError } from "./errors";

export function isLoopback(origin: string) {
  try {
    const url = new URL(origin);
    return (
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

function configuredOrigin(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.href !== `${url.origin}/` ||
      (url.protocol !== "https:" &&
        (process.env.VERCEL || !isLoopback(url.origin)))
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function unavailable(code: "CONFIG_ORIGIN" | "CONFIG_STORAGE"): never {
  console.error(`[kaam-kundali] ${code}`);
  throw new HttpError(503, "Portfolio service is unavailable.", code);
}

export function publicOrigin(requestOrigin?: string) {
  const origin = configuredOrigin(process.env.APP_ORIGIN);
  if (origin) return origin;
  if (
    !process.env.APP_ORIGIN &&
    !process.env.VERCEL &&
    process.env.NODE_ENV !== "production" &&
    requestOrigin &&
    isLoopback(requestOrigin)
  ) {
    return new URL(requestOrigin).origin;
  }
  return unavailable("CONFIG_ORIGIN");
}

export function storageConfiguration() {
  const url = configuredOrigin(process.env.SUPABASE_URL);
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key || key.startsWith("sb_publishable_"))
    return unavailable("CONFIG_STORAGE");
  return { url, key };
}

export function testFixturesEnabled() {
  return (
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL &&
    process.env.APP_TEST_MODE === "1" &&
    isLoopback(process.env.APP_ORIGIN ?? "")
  );
}
