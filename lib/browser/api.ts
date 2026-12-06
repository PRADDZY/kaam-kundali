import type { Locale } from "@/lib/domain/catalog";

export interface OwnerState {
  slug: string;
  version: number;
  status: "draft" | "published" | "withdrawn" | "deleting";
  code?: string;
}

export class ApiError extends Error {
  constructor(public status: number) {
    super("The request failed");
  }
}

export async function requestJson<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(url, { ...options, cache: "no-store" });
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<T>;
}

export function postJson<T>(url: string, value: unknown, signal?: AbortSignal) {
  return requestJson<T>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
    signal,
  });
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
