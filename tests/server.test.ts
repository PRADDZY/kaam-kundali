import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as stageAsset } from "../app/api/assets/route";
import { GET as examples } from "../app/api/examples/route";
import { GET as media } from "../app/api/media/[slug]/[asset]/route";
import { POST as owner } from "../app/api/owner/route";
import { POST as publish } from "../app/api/publish/route";
import { POST as withdraw } from "../app/api/withdraw/route";
import { checkOrigin, readJson } from "../lib/server/http";
import { sanitizeImage } from "../lib/server/images";

afterEach(() => vi.unstubAllEnvs());

describe("write request checks", () => {
  it("accepts the configured origin and rejects an origin chosen by the caller", () => {
    vi.stubEnv("APP_ORIGIN", "https://kaam.example");
    const write = (origin: string) =>
      new Request("https://kaam.example/api/publish", {
        method: "POST",
        headers: { origin, host: new URL(origin).host },
      });
    expect(() => checkOrigin(write("https://kaam.example"))).not.toThrow();
    expect(() => checkOrigin(write("https://wrong.example"))).toThrow();
  });

  it("bounds the actual payload even without a length header", async () => {
    const request = new Request("http://localhost/api/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"value":"too long"}',
    });
    await expect(readJson(request, 8)).rejects.toMatchObject({ status: 413 });
  });
});

describe("publication image boundary", () => {
  it("reorients and strips metadata from a supported image", async () => {
    const oriented = await sharp({
      create: { width: 40, height: 20, channels: 3, background: "#527a66" },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const result = await sanitizeImage(oriented);
    const metadata = await sharp(result.bytes).metadata();
    expect(result).toMatchObject({ width: 20, height: 40 });
    expect(metadata).toMatchObject({ format: "webp", width: 20, height: 40 });
    expect(metadata.exif).toBeUndefined();
  });

  it("rejects a valid SVG even when it can be decoded by Sharp", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"></svg>',
    );
    await expect(sanitizeImage(svg)).rejects.toMatchObject({ status: 415 });
  });
});

describe("owner and public route behavior", () => {
  it("preserves the published version on a rejected write and revokes fresh media and search requests", async () => {
    const origin = "http://localhost:3175";
    vi.stubEnv("APP_ORIGIN", origin);
    vi.stubEnv("APP_TEST_MODE", "1");
    vi.stubEnv("APP_TEST_STORE", "");
    vi.stubEnv("NODE_ENV", "development");

    const post = (path: string, body: unknown, cookie = "") =>
      new Request(`${origin}${path}`, {
        method: "POST",
        headers: { origin, cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const created = await owner(post("/api/owner", { action: "create" }));
    expect(created.status).toBe(201);
    const { slug, code } = await created.json();
    const session = created.headers.get("set-cookie")?.split(";")[0] ?? "";
    const stranger = await owner(post("/api/owner", { action: "create" }));
    const strangerSession =
      stranger.headers.get("set-cookie")?.split(";")[0] ?? "";
    const image = await sharp({
      create: { width: 20, height: 20, channels: 3, background: "#224433" },
    })
      .png()
      .toBuffer();
    const staged = await stageAsset(
      new Request(`${origin}/api/assets`, {
        method: "POST",
        headers: { origin, cookie: session, "content-type": "image/png" },
        body: new Uint8Array(image),
      }),
    );
    expect(staged.status).toBe(201);
    const { assetId } = await staged.json();
    const readMedia = (asset: string) =>
      media(new Request(`${origin}/api/media/${slug}/${asset}`), {
        params: Promise.resolve({ slug, asset }),
      });
    expect((await readMedia(assetId)).status).toBe(404);

    const project = {
      id: randomUUID(),
      title: "Under-sink pipes",
      description: "I assisted with the pipework.",
      category: "plumbing",
      tags: ["sink"],
      role: "assisted",
      assetIds: [assetId],
    };
    const input = {
      expectedVersion: 0,
      idempotencyKey: randomUUID(),
      manifest: {
        displayName: "Test contributor",
        serviceArea: "Test area",
        language: "en",
        contact: null,
        projects: [project],
      },
    };
    expect(
      (await publish(post("/api/publish", input, strangerSession))).status,
    ).toBe(422);
    expect((await publish(post("/api/publish", input, session))).status).toBe(
      200,
    );
    expect((await publish(post("/api/publish", input, session))).status).toBe(
      200,
    );
    const invalid = {
      ...input,
      expectedVersion: 1,
      idempotencyKey: randomUUID(),
      manifest: {
        ...input.manifest,
        projects: [{ ...project, assetIds: [randomUUID()] }],
      },
    };
    expect((await publish(post("/api/publish", invalid, session))).status).toBe(
      422,
    );
    expect((await readMedia(assetId)).status).toBe(200);
    const browse = () =>
      examples(new Request(`${origin}/api/examples?category=plumbing`));
    expect((await (await browse()).json()).examples).toHaveLength(1);

    const recovered = await owner(
      post("/api/owner", { action: "recover", code }),
    );
    const restored = recovered.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect((await recovered.json()).slug).toBe(slug);
    expect((await withdraw(post("/api/withdraw", {}, restored))).status).toBe(
      200,
    );
    expect((await readMedia(assetId)).status).toBe(404);
    expect((await (await browse()).json()).examples).toEqual([]);
    expect((await publish(post("/api/publish", input, restored))).status).toBe(
      409,
    );
  });
});
