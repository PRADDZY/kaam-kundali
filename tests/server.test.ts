import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as stageAsset } from "../app/api/assets/route";
import { POST as deletePortfolio } from "../app/api/delete/route";
import { GET as examples } from "../app/api/examples/route";
import { GET as media } from "../app/api/media/[slug]/[asset]/route";
import { GET as ownerState, POST as owner } from "../app/api/owner/route";
import { GET as history } from "../app/api/owner/history/route";
import { GET as ownerPublication } from "../app/api/owner/publication/route";
import { GET as ownerMedia } from "../app/api/owner/publication/assets/[asset]/route";
import { POST as publish } from "../app/api/publish/route";
import { POST as withdraw } from "../app/api/withdraw/route";
import { checkOrigin, readJson } from "../lib/server/http";
import { sanitizeImage } from "../lib/server/images";
import { prepareAiImage } from "../lib/ai/image";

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
  it("keeps the authorized public image larger than the provider thumbnail", async () => {
    const source = await sharp({
      create: { width: 900, height: 1800, channels: 3, background: "#527a66" },
    })
      .jpeg()
      .toBuffer();
    const publicImage = await sanitizeImage(source);
    const thumbnail = await prepareAiImage(
      "data:image/jpeg;base64," + source.toString("base64"),
    );
    expect(publicImage).toMatchObject({ width: 800, height: 1600 });
    await expect(
      sharp(Buffer.from(thumbnail.data, "base64")).metadata(),
    ).resolves.toMatchObject({
      width: 320,
      height: 640,
      format: "jpeg",
    });
  });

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

    const post = (
      path: string,
      body: unknown,
      cookie = "",
      expected?: string,
    ) =>
      new Request(`${origin}${path}`, {
        method: "POST",
        headers: {
          origin,
          cookie,
          "content-type": "application/json",
          ...(expected ? { "x-expected-portfolio-slug": expected } : {}),
        },
        body: JSON.stringify(body),
      });
    const created = await owner(post("/api/owner", { action: "create" }));
    expect(created.status).toBe(201);
    const { slug, code, version, stateRevision } = await created.json();
    expect({ version, stateRevision }).toEqual({
      version: 0,
      stateRevision: 0,
    });
    const session = created.headers.get("set-cookie")?.split(";")[0] ?? "";
    const stranger = await owner(post("/api/owner", { action: "create" }));
    const strangerSession =
      stranger.headers.get("set-cookie")?.split(";")[0] ?? "";
    const strangerSlug = (await stranger.json()).slug;
    const staleWorkspaceHeaders = {
      cookie: strangerSession,
      "x-expected-portfolio-slug": slug,
    };
    for (const [path, handler] of [
      ["/api/owner", ownerState],
      ["/api/owner/history", history],
      ["/api/owner/publication", ownerPublication],
    ] as const) {
      const response = await handler(
        new Request(`${origin}${path}`, { headers: staleWorkspaceHeaders }),
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        code: "OWNER_CONTEXT_CONFLICT",
      });
    }
    const invalidAsset = await stageAsset(
      new Request(`${origin}/api/assets`, {
        method: "POST",
        headers: { origin, ...staleWorkspaceHeaders },
        body: "This must fail before reading the image.",
      }),
    );
    expect(invalidAsset.status).toBe(409);
    expect(await invalidAsset.json()).toMatchObject({
      code: "OWNER_CONTEXT_CONFLICT",
    });
    const privateHeaders = (cookie = session, expected = slug) => ({
      cookie,
      "x-expected-portfolio-slug": expected,
    });
    const summary = (cookie = session) =>
      ownerPublication(
        new Request(`${origin}/api/owner/publication`, {
          headers: privateHeaders(cookie),
        }),
      );
    expect(await (await summary()).json()).toEqual({
      version: 0,
      stateRevision: 0,
      status: "draft",
      manifest: null,
    });
    expect((await summary("")).status).toBe(404);

    const stageImage = async (background: string) => {
      const image = await sharp({
        create: { width: 20, height: 20, channels: 3, background },
      })
        .png()
        .toBuffer();
      const staged = await stageAsset(
        new Request(`${origin}/api/assets`, {
          method: "POST",
          headers: {
            origin,
            ...privateHeaders(),
            "content-type": "image/png",
          },
          body: new Uint8Array(image),
        }),
      );
      expect(staged.status).toBe(201);
      return (await staged.json()).assetId as string;
    };
    const assetId = await stageImage("#224433");
    const stagedOnlyId = await stageImage("#554433");
    const readMedia = (asset: string) =>
      media(new Request(`${origin}/api/media/${slug}/${asset}`), {
        params: Promise.resolve({ slug, asset }),
      });
    const readPrivateMedia = (
      asset: string,
      version: number,
      stateRevision: number,
      headers = privateHeaders(),
    ) =>
      ownerMedia(
        new Request(
          `${origin}/api/owner/publication/assets/${asset}?version=${version}&stateRevision=${stateRevision}`,
          { headers },
        ),
        { params: Promise.resolve({ asset }) },
      );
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
      expectedStateRevision: 0,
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
      (
        await publish(
          post("/api/publish", input, strangerSession, strangerSlug),
        )
      ).status,
    ).toBe(422);
    const publishPortfolio = (body: unknown, cookie = session) =>
      publish(post("/api/publish", body, cookie, slug));
    const published = await publishPortfolio(input);
    expect(published.status).toBe(200);
    expect(await published.json()).toEqual({
      slug,
      version: 1,
      stateRevision: 1,
      status: "published",
    });
    expect((await publishPortfolio(input)).status).toBe(200);
    expect((await publish(post("/api/publish", input, session))).status).toBe(
      409,
    );
    expect(
      (await publishPortfolio({ ...input, expectedStateRevision: 1 })).status,
    ).toBe(409);
    expect(
      (
        await publishPortfolio({
          ...input,
          manifest: { ...input.manifest, displayName: "Changed payload" },
        })
      ).status,
    ).toBe(409);
    const invalid = {
      ...input,
      expectedVersion: 1,
      expectedStateRevision: 1,
      idempotencyKey: randomUUID(),
      manifest: {
        ...input.manifest,
        projects: [{ ...project, assetIds: [randomUUID()] }],
      },
    };
    expect((await publishPortfolio(invalid)).status).toBe(422);
    expect((await readMedia(assetId)).status).toBe(200);
    const browse = () =>
      examples(new Request(`${origin}/api/examples?category=plumbing`));
    expect((await (await browse()).json()).examples).toHaveLength(1);

    const recovered = await owner(
      post("/api/owner", { action: "recover", code }),
    );
    const restored = recovered.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect((await recovered.json()).slug).toBe(slug);
    const withdrawal = (expectedStateRevision: number) =>
      withdraw(
        post("/api/withdraw", { expectedStateRevision }, restored, slug),
      );
    const withdrawn = await withdrawal(1);
    expect(withdrawn.status).toBe(200);
    expect(await withdrawn.json()).toEqual({
      slug,
      version: 1,
      stateRevision: 2,
      status: "withdrawn",
    });
    const delayed = {
      ...input,
      expectedVersion: 1,
      expectedStateRevision: 1,
      idempotencyKey: randomUUID(),
    };
    expect((await publishPortfolio(delayed, restored)).status).toBe(409);
    expect((await readMedia(assetId)).status).toBe(404);
    expect((await (await browse()).json()).examples).toEqual([]);
    const withdrawnSummary = await summary(restored);
    expect(withdrawnSummary.headers.get("cache-control")).toContain("no-store");
    expect(await withdrawnSummary.json()).toEqual({
      version: 1,
      stateRevision: 2,
      status: "withdrawn",
      manifest: input.manifest,
    });
    const privatePhoto = await readPrivateMedia(assetId, 1, 2);
    expect(privatePhoto.status).toBe(200);
    expect(privatePhoto.headers.get("cache-control")).toContain("no-store");
    expect(privatePhoto.headers.get("content-type")).toBe("image/webp");
    expect((await readPrivateMedia(assetId, 1, 1)).status).toBe(409);
    expect((await readPrivateMedia(stagedOnlyId, 1, 2)).status).toBe(404);
    expect(
      (await readPrivateMedia(assetId, 1, 2, privateHeaders(strangerSession)))
        .status,
    ).toBe(409);
    expect((await publishPortfolio(input, restored)).status).toBe(409);
    const republished = await publishPortfolio(
      {
        ...delayed,
        expectedStateRevision: 2,
        manifest: {
          ...input.manifest,
          projects: [{ ...project, assetIds: [stagedOnlyId] }],
        },
      },
      restored,
    );
    expect(republished.status).toBe(200);
    expect(await republished.json()).toEqual({
      slug,
      version: 2,
      stateRevision: 3,
      status: "published",
    });
    expect((await withdrawal(1)).status).toBe(409);
    expect((await readMedia(stagedOnlyId)).status).toBe(200);
    expect((await readPrivateMedia(assetId, 2, 3)).status).toBe(404);
    const deletion = (expectedStateRevision: number) =>
      deletePortfolio(
        post("/api/delete", { expectedStateRevision }, restored, slug),
      );
    expect((await deletion(2)).status).toBe(409);
    expect((await readMedia(stagedOnlyId)).status).toBe(200);
    const deleted = await deletion(3);
    expect(deleted.status).toBe(200);
    expect(deleted.headers.get("set-cookie")).toBeNull();
    expect((await readMedia(stagedOnlyId)).status).toBe(404);
    expect((await publishPortfolio(input, restored)).status).toBe(404);
  });
});
