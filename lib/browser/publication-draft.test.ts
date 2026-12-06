import { describe, expect, it } from "vitest";
import {
  createDraft,
  editProject,
  makeProject,
  type DraftPhoto,
} from "./draft";
import {
  comparePublication,
  makeManifest,
  mapManifestAssets,
  rememberPublishedAssets,
  reviewManifest,
  restorePublishedDraft,
  reusableAssetId,
} from "./publication-draft";
import { publicationImage } from "./photos";

function setup() {
  const draft = createDraft("my-work", "mr");
  const before: DraftPhoto = {
    id: crypto.randomUUID(),
    name: "before.jpg",
    preview: "data:image/jpeg;base64,AAAA",
    private: false,
    sha256: "before",
  };
  const after = { ...before, id: crypto.randomUUID(), sha256: "after" };
  const project = {
    ...makeProject(),
    title: "Kitchen pipework",
    description: "Fitted a new pipe.",
    role: "carried-out" as const,
    canShare: true,
    approved: true,
    photoIds: [before.id, after.id],
    publicIds: [before.id, after.id],
    before: before.id,
    after: after.id,
    confirmedPair: true,
  };
  return {
    ...draft,
    photos: [before, after],
    projects: [project],
    profile: {
      displayName: "Ramesh",
      serviceArea: "Pune",
      contact: "91 98765 43210",
    },
  };
}

describe("publication review", () => {
  it("retains each unresolved profile or project error after a field is corrected", () => {
    const draft = {
      ...setup(),
      projects: [],
      profile: { displayName: " ", serviceArea: "", contact: "123" },
    };
    expect(reviewManifest(draft).errors).toEqual(
      new Set(["displayName", "serviceArea", "contact", "projects"]),
    );
    draft.profile.displayName = "Workshop";
    expect(reviewManifest(draft).errors).toEqual(
      new Set(["serviceArea", "contact", "projects"]),
    );
    expect(reviewManifest(setup()).errors.size).toBe(0);
  });
  it("updates both the comparison and distinct count when sanitization deduplicates photos", () => {
    const draft = setup();
    const initial = makeManifest(draft)!;
    const id = crypto.randomUUID();
    const staged = new Map(draft.photos.map((photo) => [photo.id, id]));
    const result = mapManifestAssets(initial, staged);
    expect(result).toMatchObject({
      changed: true,
      photoCountChanged: true,
      collapsedProjectIds: [draft.projects[0].id],
    });
    expect(result.manifest.projects[0].beforeAfter).toBeUndefined();
    expect(result.manifest.projects[0].assetIds).toEqual([id]);
    expect(result.previewAssetIds.get(id)).toBe(draft.photos[0].id);
  });

  it("keeps comparisons when staging only assigns new IDs", () => {
    const draft = setup();
    const staged = new Map(
      draft.photos.map((photo) => [photo.id, crypto.randomUUID()]),
    );
    const published = mapManifestAssets(makeManifest(draft)!, staged);
    expect(published.changed).toBe(false);
    expect(published.manifest.projects[0].beforeAfter).toEqual({
      before: staged.get(draft.projects[0].before),
      after: staged.get(draft.projects[0].after),
    });
  });

  it("compares public IDs with the scoped asset mapping and identifies omissions after editing", () => {
    const draft = setup();
    const staged = new Map(
      draft.photos.map((photo) => [photo.id, crypto.randomUUID()]),
    );
    const published = mapManifestAssets(makeManifest(draft)!, staged).manifest;
    const saved = rememberPublishedAssets(draft, staged);
    expect(comparePublication(saved, published).hasUnpublishedChanges).toBe(
      false,
    );
    const edited = editProject(saved, saved.projects[0].id, {
      title: "Edited",
    });
    expect(comparePublication(edited, published)).toMatchObject({
      removedProjects: [
        { id: draft.projects[0].id, title: draft.projects[0].title },
      ],
      removedPhotos: [{ assetIds: [...staged.values()] }],
      readyProjects: 0,
      reviewProjects: 1,
      hasUnpublishedChanges: true,
      contactChanged: false,
    });
    expect(comparePublication(edited, undefined).comparisonAvailable).toBe(
      false,
    );
  });

  it("defers photo omissions when a newly selected photo may resolve to a published derivative", () => {
    const draft = setup();
    const staged = new Map(
      draft.photos.map((photo) => [photo.id, crypto.randomUUID()]),
    );
    const published = mapManifestAssets(makeManifest(draft)!, staged).manifest;
    const saved = rememberPublishedAssets(draft, staged);
    const original = saved.photos[0];
    const replacement = {
      ...original,
      id: crypto.randomUUID(),
      sha256: "replacement",
    };
    const candidate = {
      ...saved,
      photos: [replacement, saved.photos[1]],
      projects: [
        {
          ...saved.projects[0],
          photoIds: [replacement.id, saved.photos[1].id],
          publicIds: [replacement.id, saved.photos[1].id],
          before: replacement.id,
        },
      ],
    };
    expect(comparePublication(candidate, published)).toMatchObject({
      comparisonAvailable: false,
      hasUnpublishedChanges: true,
      removedPhotos: [],
    });
    const proposal = makeManifest(candidate)!;
    const finalIds = new Map(staged).set(
      replacement.id,
      staged.get(original.id)!,
    );
    expect(
      comparePublication(candidate, published, proposal, finalIds),
    ).toMatchObject({
      comparisonAvailable: true,
      hasUnpublishedChanges: false,
      removedPhotos: [],
    });
  });

  it("preserves restored public selections while requiring a new review", () => {
    const draft = setup();
    const manifest = makeManifest(draft)!;
    const previews = new Map(
      draft.photos.map((photo) => [photo.id, photo.preview]),
    );
    const restored = restorePublishedDraft("my-work", manifest, previews);
    const [project] = restored.projects;
    expect(restored.language).toBe("mr");
    expect(project).toMatchObject({
      id: draft.projects[0].id,
      approved: false,
      confirmedPair: true,
      role: "carried-out",
      publicIds: manifest.projects[0].assetIds,
    });
    expect(reusableAssetId(restored, restored.photos[0].id, manifest)).toBe(
      manifest.projects[0].assetIds[0],
    );
    expect(
      reusableAssetId(
        { ...restored, portfolioSlug: "another" },
        restored.photos[0].id,
        manifest,
      ),
    ).toBeUndefined();
  });

  it("can restage a restored WebP derivative when its saved asset is unavailable", async () => {
    const preview = "data:image/webp;base64,UklGRgAAAABXRUJQ";
    const blob = await publicationImage(preview);
    expect(blob.type).toBe("image/webp");
    expect(await blob.text()).toContain("WEBP");
  });
});
