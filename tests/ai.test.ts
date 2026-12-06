import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  AI_MAX_THUMBNAIL_BYTES,
  draftRequestSchema,
  parseDraftSuggestions,
  parseQuerySuggestion,
} from "../lib/ai/contracts";
import { prepareAiImage } from "../lib/ai/image";
import { replayDemo } from "../lib/ai/replay";
import demo from "../public/demo/manifest.json";

const jpeg = "data:image/jpeg;base64,AAAA";
const photo = {
  id: "photo-1",
  title: "Sink pipework",
  caption: "White pipes beneath a kitchen sink.",
  category: "plumbing",
  tags: ["pipework"],
  groupId: "sink",
  disposition: "group",
};

describe("AI input", () => {
  it("rejects duplicate input IDs and accepts only explicit consent", () => {
    const image = { id: "test", dataUrl: jpeg };
    expect(
      draftRequestSchema.safeParse({
        consent: true,
        locale: "en",
        revision: 0,
        images: [image, image],
      }).success,
    ).toBe(false);
    expect(
      draftRequestSchema.safeParse({
        consent: false,
        locale: "en",
        revision: 0,
        images: [image],
      }).success,
    ).toBe(false);
    expect(
      draftRequestSchema.safeParse({
        consent: true,
        locale: "en",
        revision: 0,
        images: [image],
      }).success,
    ).toBe(true);
  });

  it("rejects invalid bytes even with an allowed data URL media type", async () => {
    await expect(prepareAiImage(jpeg)).rejects.toThrow(
      "Could not read this photo.",
    );
  });

  it("does not try to decode an oversized request thumbnail", async () => {
    const encoded = Buffer.alloc(AI_MAX_THUMBNAIL_BYTES + 1).toString("base64");
    await expect(
      prepareAiImage(`data:image/jpeg;base64,${encoded}`),
    ).rejects.toThrow("The thumbnail is too large.");
  });

  it("strips source metadata and rejects a mismatched media type", async () => {
    const bytes = await sharp({
      create: { width: 12, height: 12, channels: 3, background: "grey" },
    })
      .withMetadata()
      .jpeg()
      .toBuffer();
    const base64 = bytes.toString("base64");
    const image = await prepareAiImage(`data:image/jpeg;base64,${base64}`);
    const metadata = await sharp(Buffer.from(image.data, "base64")).metadata();
    expect(metadata).toMatchObject({ format: "jpeg", width: 12, height: 12 });
    expect(metadata.exif).toBeUndefined();
    expect(metadata.icc).toBeUndefined();
    await expect(
      prepareAiImage(`data:image/png;base64,${base64}`),
    ).rejects.toThrow("Could not read this photo.");
  });
});

describe("AI suggestions", () => {
  it("rejects a trade classification for an excluded photo", () => {
    expect(() =>
      parseDraftSuggestions(
        {
          photos: [{ ...photo, groupId: null, disposition: "exclude" }],
        },
        ["photo-1"],
      ),
    ).toThrow("An excluded photo must have no category.");
  });

  it("requires one result per supplied ID with tags from the suggested category", () => {
    expect(() =>
      parseDraftSuggestions({ photos: [photo, photo] }, ["photo-1", "missing"]),
    ).toThrow();
    expect(() =>
      parseDraftSuggestions({ photos: [{ ...photo, id: "forged" }] }, [
        "photo-1",
      ]),
    ).toThrow();
    expect(() =>
      parseDraftSuggestions({ photos: [{ ...photo, tags: ["wiring"] }] }, [
        "photo-1",
      ]),
    ).toThrow();
    expect(parseDraftSuggestions({ photos: [photo] }, ["photo-1"])).toEqual([
      photo,
    ]);
  });

  it("keeps a customer category unset for uncertain photos and disallows unsupported values", () => {
    expect(
      parseQuerySuggestion({
        category: null,
        tags: [],
        reason: "The job is unclear.",
      }),
    ).toMatchObject({
      category: null,
    });
    expect(() =>
      parseQuerySuggestion({
        category: "electrical",
        tags: ["grout"],
        reason: "A wall.",
      }),
    ).toThrow();
    expect(() =>
      parseQuerySuggestion({
        category: null,
        tags: ["sink"],
        reason: "A wall.",
      }),
    ).toThrow();
  });
});

describe("saved sample suggestions", () => {
  it("matches the byte hashes of all 12 selections and rejects a changed image", async () => {
    const hashes = await Promise.all(
      demo.files.map(async ({ url }) => {
        const bytes = await readFile(`public${url}`);
        return createHash("sha256").update(bytes).digest("hex");
      }),
    );
    expect(hashes).toHaveLength(12);
    expect(new Set(hashes).size).toBe(11);
    const suggestions = replayDemo(hashes);
    expect(
      suggestions?.filter(({ disposition }) => disposition === "exclude"),
    ).toHaveLength(2);
    expect(suggestions?.find(({ id }) => id === "carpentry-03")).toMatchObject({
      groupId: "painting",
    });
    expect(replayDemo(["changed", ...hashes.slice(1)])).toBeNull();
    expect(replayDemo(hashes.slice(1))).toBeNull();
  });
});
