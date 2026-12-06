import { afterEach, describe, expect, it, vi } from "vitest";
import { publicOrigin, storageConfiguration } from "@/lib/server/runtime";
import { portfolioLink, projectLink } from "@/lib/domain/enquiry";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runtime settings", () => {
  it("uses the configured origin for hosted links and rejects missing or malformed configuration", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("APP_ORIGIN", "https://published.example/");
    expect(publicOrigin("https://candidate.example")).toBe(
      "https://published.example",
    );

    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const origin of [
      undefined,
      "https://published.example/path",
      "http://127.0.0.1:3000",
    ]) {
      vi.stubEnv("APP_ORIGIN", origin);
      expect(() => publicOrigin("http://127.0.0.1:3000")).toThrow(
        "Portfolio service is unavailable.",
      );
    }
    expect(diagnostic).toHaveBeenCalledWith("[kaam-kundali] CONFIG_ORIGIN");
  });

  it("allows a loopback request origin in local development", () => {
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_ORIGIN", undefined);
    expect(publicOrigin("http://127.0.0.1:3175")).toBe("http://127.0.0.1:3175");
  });

  it("requires a usable server storage configuration without logging its contents", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("SUPABASE_URL", "https://storage.example/");
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-private-key");
    expect(storageConfiguration()).toEqual({
      url: "https://storage.example",
      key: "test-private-key",
    });
    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SUPABASE_URL", "https://storage.example/private-test-value");
    expect(() => storageConfiguration()).toThrow(
      "Portfolio service is unavailable.",
    );
    expect(diagnostic).toHaveBeenCalledWith("[kaam-kundali] CONFIG_STORAGE");
  });
});

it("constructs a link to the selected project using the canonical portfolio URL", () => {
  const base = portfolioLink("https://published.example", "sample-workshop");
  expect(projectLink(base, "project-1")).toBe(
    "https://published.example/p/sample-workshop#project-1",
  );
});
