import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Suggestion } from "@/lib/ai/contracts";
import { analyzePhotos } from "./analyze-photos";
import { postJson, type OwnerState } from "./api";
import { createDraft, makeProject, type DraftState } from "./draft";
import { aiImage } from "./photos";

vi.mock("./api", () => ({ postJson: vi.fn() }));
vi.mock("./photos", () => ({ aiImage: vi.fn() }));

const image = { id: "one", dataUrl: "data:image/jpeg;base64,dGVzdA==" };
const suggestion: Suggestion = {
  id: image.id,
  title: "Sink",
  caption: "Pipework",
  category: "plumbing",
  tags: ["sink"],
  disposition: "group",
  groupId: "sink",
};
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function setup() {
  const draft: DraftState = {
    ...createDraft("original"),
    photos: [
      {
        ...image,
        preview: image.dataUrl,
        name: "sink.jpg",
        sha256: "sink",
        private: false,
      },
    ],
  };
  const owner: OwnerState = {
    slug: "original",
    version: 0,
    stateRevision: 0,
    status: "draft",
  };
  const context: {
    draft: DraftState;
    owner: OwnerState | null;
    consent: boolean;
  } = { draft, owner, consent: true };
  const controller = new AbortController();
  const apply = vi.fn();
  const verify = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  return {
    context,
    controller,
    apply,
    verify,
    analyze: () =>
      analyzePhotos(() => context, controller.signal, verify, apply),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(aiImage).mockImplementation(async ({ id }) => ({ ...image, id }));
  vi.mocked(postJson).mockResolvedValue({ revision: 0, photos: [suggestion] });
});

describe("consented photo suggestions", () => {
  it("does not dispatch if a different tab saved a new generation or storage fails", async () => {
    const { verify, analyze, apply } = setup();
    verify
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error("Unavailable"));
    await expect(analyze()).resolves.toBe("unverified");
    await expect(analyze()).resolves.toBe("unverified");
    expect(postJson).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });
  it("rechecks live consent after waiting for the saved generation", async () => {
    const { verify, analyze, context } = setup();
    const checking = pending<void>();
    const checked = pending<boolean>();
    verify.mockImplementation(() => {
      checking.resolve();
      return checked.promise;
    });
    const result = analyze();
    await checking.promise;
    context.consent = false;
    checked.resolve(true);
    await expect(result).resolves.toBe("stale");
    expect(postJson).not.toHaveBeenCalled();
  });
  it("discards a response when another tab saved during the provider request", async () => {
    const { verify, analyze, apply } = setup();
    verify.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(analyze()).resolves.toBe("unverified");
    expect(postJson).toHaveBeenCalledOnce();
    expect(apply).not.toHaveBeenCalled();
  });
  it.each([
    "private",
    "placed",
    "assigned",
    "removed",
    "consent withdrawn",
    "canceled",
    "draft replaced",
  ] as const)(
    "sends no thumbnails when %s changes during encoding",
    async (change) => {
      const { context, controller, apply, analyze } = setup();
      const encoding = pending<typeof image>();
      vi.mocked(aiImage).mockReturnValue(encoding.promise);
      const result = analyze();
      expect(aiImage).toHaveBeenCalledOnce();
      if (change === "private") context.draft.photos[0].private = true;
      if (change === "placed") context.draft.photos[0].placementEdited = true;
      if (change === "assigned")
        context.draft.projects = [{ ...makeProject(), photoIds: [image.id] }];
      if (change === "removed") context.draft.photos = [];
      if (change === "consent withdrawn") context.consent = false;
      if (change === "canceled") controller.abort();
      if (change === "draft replaced")
        context.draft = { ...context.draft, draftId: crypto.randomUUID() };
      encoding.resolve(image);
      await expect(result).resolves.toBe("stale");
      expect(postJson).not.toHaveBeenCalled();
      expect(apply).not.toHaveBeenCalled();
    },
  );
  it.each(["owner", "manual edit", "cancellation"] as const)(
    "discards a delayed response after %s",
    async (change) => {
      const { context, controller, apply, analyze } = setup();
      const sending = pending<void>();
      const reply = pending<unknown>();
      vi.mocked(postJson).mockImplementation(() => {
        sending.resolve();
        return reply.promise;
      });
      const result = analyze();
      await sending.promise;
      if (change === "owner")
        context.owner = { ...context.owner!, slug: "new-owner" };
      if (change === "manual edit")
        context.draft = {
          ...context.draft,
          revision: 1,
          profile: { ...context.draft.profile, displayName: "Corrected" },
        };
      if (change === "cancellation") controller.abort();
      reply.resolve({ revision: 0, photos: [suggestion] });
      await expect(result).resolves.toBe("stale");
      expect(apply).not.toHaveBeenCalled();
    },
  );
  it("rechecks permission for a later batch and discards the earlier batch when consent changes", async () => {
    const { context, apply, analyze } = setup();
    const photos = Array.from({ length: 7 }, (_, index) => ({
      ...context.draft.photos[0],
      id: "photo-" + index,
    }));
    context.draft.photos = photos;
    const last = photos.at(-1)!;
    const started = pending<void>();
    const encoding = pending<typeof image>();
    vi.mocked(aiImage).mockImplementation(async ({ id }) => {
      if (id !== last.id) return { ...image, id };
      started.resolve();
      return encoding.promise;
    });
    vi.mocked(postJson).mockResolvedValue({
      revision: 0,
      photos: photos.slice(0, -1).map(({ id }) => ({ ...suggestion, id })),
    });
    const result = analyze();
    await started.promise;
    context.consent = false;
    encoding.resolve({ ...image, id: last.id });
    await expect(result).resolves.toBe("stale");
    expect(postJson).toHaveBeenCalledTimes(1);
    expect(apply).not.toHaveBeenCalled();
  });
  it("reports individual encoding failures and accepts suggestions only for the remaining photos", async () => {
    const { context, apply, analyze } = setup();
    context.draft.photos.unshift({
      ...context.draft.photos[0],
      id: "bad",
      name: "bad.jpg",
    });
    vi.mocked(aiImage).mockRejectedValueOnce(new Error("Decode failed"));
    await expect(analyze()).resolves.toBe("applied");
    expect(postJson).toHaveBeenCalledWith(
      "/api/ai/draft",
      { consent: true, locale: "en", revision: 0, images: [image] },
      expect.any(AbortSignal),
    );
    expect(apply).toHaveBeenCalledExactlyOnceWith(
      [{ ...suggestion, groupId: "0-sink" }],
      ["bad.jpg"],
    );
  });
  it("applies failure information only while the saved draft is still current", async () => {
    const { verify, analyze, apply } = setup();
    vi.mocked(postJson).mockResolvedValue({
      revision: 0,
      photos: [],
      failedIds: [image.id],
    });
    verify.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(analyze()).resolves.toBe("unverified");
    expect(apply).not.toHaveBeenCalled();
    await expect(analyze()).resolves.toBe("applied");
    expect(apply).toHaveBeenCalledExactlyOnceWith([], ["sink.jpg"]);
  });
  it("reports no eligible work for samples, private, manually placed and assigned photos", async () => {
    const { context, analyze, apply } = setup();
    context.draft.demo = true;
    await expect(analyze()).resolves.toBe("no-eligible-work");
    context.draft.demo = false;
    context.draft.photos[0].private = true;
    await expect(analyze()).resolves.toBe("no-eligible-work");
    context.draft.photos[0].private = false;
    context.draft.photos[0].placementEdited = true;
    await expect(analyze()).resolves.toBe("no-eligible-work");
    context.draft.photos[0].placementEdited = false;
    context.draft.projects = [{ ...makeProject(), photoIds: [image.id] }];
    await expect(analyze()).resolves.toBe("no-eligible-work");
    expect(aiImage).not.toHaveBeenCalled();
    expect(postJson).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });
});
