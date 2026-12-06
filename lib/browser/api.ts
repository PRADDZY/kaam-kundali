import type { Locale } from "@/lib/domain/catalog";
import type { PublicationManifest } from "@/lib/domain/publication";

export interface OwnerState {
  slug: string;
  version: number;
  stateRevision: number;
  status: "draft" | "published" | "withdrawn" | "deleting";
  code?: string;
}

export type PublicationSummary = Pick<
  OwnerState,
  "version" | "stateRevision" | "status"
> & { manifest: PublicationManifest | null };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code?: string,
  ) {
    super("The request failed");
  }
}

async function request(url: string, options?: RequestInit) {
  const response = await fetch(url, { ...options, cache: "no-store" });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const code =
      payload && typeof payload === "object" && "code" in payload
        ? payload.code
        : undefined;
    throw new ApiError(
      response.status,
      typeof code === "string" ? code : undefined,
    );
  }
  return response;
}

export async function requestJson<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const response = await request(url, options);
  return response.json() as Promise<T>;
}

export function postJson<T>(url: string, value: unknown, signal?: AbortSignal) {
  return requestJson<T>(url, jsonOptions(value, signal));
}

function jsonOptions(value: unknown, signal?: AbortSignal): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
    signal,
  };
}

function ownerOptions(slug: string, options?: RequestInit): RequestInit {
  const headers = new Headers(options?.headers);
  headers.set("X-Expected-Portfolio-Slug", slug);
  return { ...options, headers };
}

export function requestOwnerJson<T>(
  url: string,
  slug: string,
  options?: RequestInit,
) {
  return requestJson<T>(url, ownerOptions(slug, options));
}

export function postOwnerJson<T>(
  url: string,
  slug: string,
  value: unknown,
  signal?: AbortSignal,
) {
  return requestOwnerJson<T>(url, slug, jsonOptions(value, signal));
}

export function getOwner(signal?: AbortSignal, slug?: string) {
  return slug
    ? requestOwnerJson<OwnerState>("/api/owner", slug, { signal })
    : requestJson<OwnerState>("/api/owner", { signal });
}

export async function getActiveOwner(signal?: AbortSignal, slug?: string) {
  try {
    return await getOwner(signal, slug);
  } catch (error) {
    if (error instanceof ApiError && error.code === "OWNER_NOT_FOUND")
      return null;
    if (
      slug &&
      error instanceof ApiError &&
      error.code === "OWNER_CONTEXT_CONFLICT"
    )
      return getActiveOwner(signal);
    throw error;
  }
}

export function getPublication(slug: string, signal?: AbortSignal) {
  return requestOwnerJson<PublicationSummary>("/api/owner/publication", slug, {
    signal,
  });
}

export async function getPublicationAsset(
  {
    slug,
    version,
    stateRevision,
  }: Pick<OwnerState, "slug" | "version" | "stateRevision">,
  assetId: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({
    version: String(version),
    stateRevision: String(stateRevision),
  });
  const response = await request(
    `/api/owner/publication/assets/${encodeURIComponent(assetId)}?${query}`,
    ownerOptions(slug, { signal }),
  );
  return response.blob();
}

export function preferredLocale(): Locale {
  try {
    const value = localStorage.getItem("kaam-kundali-language");
    if (value === "hi" || value === "mr") return value;
  } catch {
    // Localization remains available if storage is disabled.
  }
  return "en";
}

export function rememberLocale(locale: Locale) {
  document.documentElement.lang = locale;
  try {
    localStorage.setItem("kaam-kundali-language", locale);
  } catch {
    // The current page can still use the selected language.
  }
}
