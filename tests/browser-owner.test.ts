import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/browser/api";
import { createDraft, makeProject } from "@/lib/browser/draft";
import type { PublicationManifest } from "@/lib/domain/publication";
import * as workflow from "@/lib/browser/workspace-publication";

const owner = {
  slug: "portfolio-a",
  status: "published" as const,
  version: 3,
  stateRevision: 5,
};

afterEach(() => vi.unstubAllGlobals());

describe("owner requests", () => {
  it("scopes a publication control request to the displayed owner and revision", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(owner));
    vi.stubGlobal("fetch", fetch);

    await api.postOwnerJson("/api/withdraw", owner.slug, {
      expectedStateRevision: owner.stateRevision,
    });

    const [path, options] = fetch.mock.calls[0];
    expect(path).toBe("/api/withdraw");
    expect(new Headers(options.headers).get("X-Expected-Portfolio-Slug")).toBe(
      owner.slug,
    );
    expect(JSON.parse(options.body)).toEqual({ expectedStateRevision: 5 });
  });

  it("keeps an owner-context error distinct from a stale publication", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ code: "OWNER_CONTEXT_CONFLICT" }, { status: 409 }),
        ),
    );

    await expect(api.requestJson("/api/owner/history")).rejects.toMatchObject({
      status: 409,
      code: "OWNER_CONTEXT_CONFLICT",
    });
  });

  it("recognizes a fresh session without swallowing unrelated owner lookup failures", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ code: "OWNER_NOT_FOUND" }, { status: 404 }),
      )
      .mockResolvedValueOnce(
        Response.json({ code: "UNAVAILABLE" }, { status: 503 }),
      );
    vi.stubGlobal("fetch", fetch);
    await expect(api.getActiveOwner()).resolves.toBeNull();
    await expect(api.getActiveOwner()).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
  });

  it("requests latest publication images with their owner, version and revision", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("image"));
    vi.stubGlobal("fetch", fetch);

    const asset = await api.getPublicationAsset(owner, "asset-id");

    expect(await asset.text()).toBe("image");
    const [path, options] = fetch.mock.calls[0];
    expect(path).toBe(
      "/api/owner/publication/assets/asset-id?version=3&stateRevision=5",
    );
    expect(new Headers(options.headers).get("X-Expected-Portfolio-Slug")).toBe(
      owner.slug,
    );
    expect(options.cache).toBe("no-store");
  });
});

function comparisonDraft() {
  const before = crypto.randomUUID();
  const after = crypto.randomUUID();
  const project = {
    ...makeProject(),
    title: "Cabinet",
    description: "I assembled the wall cabinet.",
    role: "team" as const,
    photoIds: [before, after],
    publicIds: [before, after],
    before,
    after,
    confirmedPair: true,
    canShare: true,
    approved: true,
  };
  const draft = {
    ...createDraft(owner.slug),
    projects: [project],
    photos: [before, after].map((id) => ({
      id,
      name: id,
      sha256: id,
      preview: "data:image/jpeg;base64,AAAA",
      private: false,
    })),
  };
  const manifest: PublicationManifest = {
    displayName: "Worker",
    language: "en",
    serviceArea: "Pune",
    contact: null,
    projects: [
      {
        id: project.id,
        title: project.title,
        description: project.description,
        role: project.role,
        category: project.category,
        tags: [],
        assetIds: [before, after],
        beforeAfter: { before, after },
      },
    ],
  };
  return { draft, manifest, before, after, project };
}

it("sends a collapsed comparison back to approval while reusing its staged photo", () => {
  const { draft, manifest, before, after, project } = comparisonDraft();
  const staged = crypto.randomUUID();
  const original = workflow.createPublicationAttempt(draft, owner, manifest);
  original.staged.set(before, staged);
  original.staged.set(after, staged);

  const revised = workflow.reviewCollapsedComparisons(draft, [project.id]);

  expect(revised.projects[0]).toMatchObject({
    before: "",
    after: "",
    confirmedPair: false,
    approved: false,
  });
  expect(workflow.matchesPublicationAttempt(original, revised, owner)).toBe(
    false,
  );
  const next = workflow.createPublicationAttempt(
    revised,
    owner,
    manifest,
    original,
  );
  expect(next.key).not.toBe(original.key);
  expect(next.staged.get(before)).toBe(staged);
  expect(
    workflow.createPublicationAttempt(
      revised,
      { ...owner, stateRevision: 6 },
      manifest,
      original,
    ).staged.size,
  ).toBe(0);
});

it("retries interrupted staging without re-uploading a committed asset or publishing the draft", async () => {
  const { draft, manifest, before, after } = comparisonDraft();
  const attempt = workflow.createPublicationAttempt(draft, owner, manifest);
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  const stage = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ assetId: first }))
    .mockResolvedValueOnce(
      Response.json({ code: "UNAVAILABLE" }, { status: 503 }),
    )
    .mockResolvedValueOnce(Response.json({ assetId: second }));
  const nativeFetch = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, options: RequestInit) => {
    if (url.startsWith("data:")) return nativeFetch(url);
    expect(url).toEqual("/api/assets");
    expect(
      new Headers(options.headers).get("X-Expected-Portfolio-Slug"),
    ).toEqual(owner.slug);
    return stage();
  });

  const prepare = () =>
    workflow.preparePublication(
      attempt,
      draft,
      null,
      new AbortController().signal,
    );
  await expect(prepare()).rejects.toMatchObject({ status: 503 });
  expect([...attempt.staged]).toEqual([[before, first]]);
  const final = await prepare();
  expect(final.manifest.projects[0].beforeAfter).toEqual({
    before: first,
    after: second,
  });
  expect(attempt.staged.get(after)).toEqual(second);
  expect(stage).toHaveBeenCalledTimes(3);
});
