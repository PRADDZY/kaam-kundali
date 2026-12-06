import {
  manifestSchema,
  projectSchema,
  publicCounts,
  type PublicationManifest,
  type PublicProject,
} from "@/lib/domain/publication";
import {
  createDraft,
  isConfirmedPair,
  isReviewable,
  makeProject,
  photoIdentity,
  type DraftState,
} from "./draft";

function publicProfile(draft: DraftState) {
  const enteredContact = draft.profile.contact.replace(/[ ()-]/g, "");
  return {
    displayName: draft.profile.displayName.trim(),
    serviceArea: draft.profile.serviceArea.trim(),
    language: draft.language,
    contact:
      !draft.demo && enteredContact
        ? "+" + enteredContact.replace(/^\+/, "")
        : null,
    ...(draft.demo ? { demo: true as const } : {}),
  };
}

function readyProjects(draft: DraftState): PublicProject[] {
  const canonical = new Map<string, string>();
  const byPhoto = new Map(draft.photos.map((photo) => [photo.id, photo]));
  function canonicalId(id: string) {
    const photo = byPhoto.get(id);
    if (!photo || photo.private)
      throw new Error("Review references a missing photo.");
    const identity = photoIdentity(photo);
    const selected = canonical.get(identity) ?? id;
    canonical.set(identity, selected);
    return selected;
  }
  return draft.projects.flatMap((project) => {
    if (
      !project.approved ||
      !isReviewable(project, draft.photos) ||
      !project.publicIds.every(
        (id) => byPhoto.has(id) && !byPhoto.get(id)?.private,
      )
    )
      return [];
    const assetIds = [...new Set(project.publicIds.map(canonicalId))];
    const result = projectSchema.safeParse({
      id: project.id,
      title: project.title,
      description: project.description,
      role: project.role,
      category: project.category,
      tags: project.tags,
      assetIds,
      ...(project.date ? { date: project.date } : {}),
      ...(isConfirmedPair(project, draft.photos)
        ? {
            beforeAfter: {
              before: canonicalId(project.before),
              after: canonicalId(project.after),
            },
          }
        : {}),
    });
    return result.success ? [result.data] : [];
  });
}

export function reviewManifest(draft: DraftState) {
  const result = manifestSchema.safeParse({
    ...publicProfile(draft),
    projects: readyProjects(draft),
  });
  const errors = new Set<keyof DraftState["profile"] | "projects">();
  if (!result.success) {
    for (const { path } of result.error.issues) {
      const field = path[0];
      errors.add(
        field === "displayName" ||
          field === "serviceArea" ||
          field === "contact"
          ? field
          : "projects",
      );
    }
  }
  return { manifest: result.success ? result.data : null, errors };
}

export function makeManifest(draft: DraftState): PublicationManifest | null {
  return reviewManifest(draft).manifest;
}

export function mapManifestAssets(
  manifest: PublicationManifest,
  mapping: ReadonlyMap<string, string>,
) {
  const collapsedProjectIds: string[] = [];
  const previewAssetIds = new Map<string, string>();
  const assetId = (localId: string) => {
    const mapped = mapping.get(localId);
    if (!mapped) throw new Error("Photo staging is incomplete.");
    if (!previewAssetIds.has(mapped)) previewAssetIds.set(mapped, localId);
    return mapped;
  };
  const projects = manifest.projects.map(({ beforeAfter, ...project }) => {
    const assetIds = [...new Set(project.assetIds.map(assetId))];
    const pair = beforeAfter && {
      before: assetId(beforeAfter.before),
      after: assetId(beforeAfter.after),
    };
    if (pair && pair.before === pair.after)
      collapsedProjectIds.push(project.id);
    return {
      ...project,
      assetIds,
      ...(pair && pair.before !== pair.after ? { beforeAfter: pair } : {}),
    };
  });
  const candidate = manifestSchema.parse({ ...manifest, projects });
  const photoCountChanged =
    publicCounts(manifest).photos !== publicCounts(candidate).photos;
  return {
    manifest: candidate,
    changed: photoCountChanged || collapsedProjectIds.length > 0,
    collapsedProjectIds,
    photoCountChanged,
    previewAssetIds,
  };
}

function knownAssets(
  draft: DraftState,
  published: PublicationManifest | null | undefined,
) {
  const assets = new Set(
    published?.projects.flatMap((project) => project.assetIds),
  );
  const mapping = new Map<string, string>();
  if (!draft.portfolioSlug) return mapping;
  for (const photo of draft.photos) {
    const source = photo.sourceAsset;
    if (source && source.portfolioSlug !== draft.portfolioSlug) continue;
    const id = [draft.assetMapping?.[photo.id], source?.assetId].find(
      (asset): asset is string => Boolean(asset && assets.has(asset)),
    );
    if (id) mapping.set(photo.id, id);
  }
  return mapping;
}

export function reusableAssetId(
  draft: DraftState,
  localPhotoId: string,
  published: PublicationManifest | null | undefined,
) {
  return knownAssets(draft, published).get(localPhotoId);
}

export function rememberPublishedAssets(
  draft: DraftState,
  staged: ReadonlyMap<string, string>,
): DraftState {
  if (!draft.portfolioSlug) return draft;
  const mappedByIdentity = new Map<string, string>();
  for (const photo of draft.photos) {
    const id = staged.get(photo.id);
    if (id) mappedByIdentity.set(photoIdentity(photo), id);
  }
  const entries = draft.photos.flatMap((photo) => {
    const assetId = mappedByIdentity.get(photoIdentity(photo));
    return assetId ? [[photo.id, assetId] as const] : [];
  });
  return {
    ...draft,
    assetMapping: Object.fromEntries(entries),
    revision: draft.revision + 1,
  };
}

export function comparePublication(
  draft: DraftState,
  published: PublicationManifest | null | undefined,
  proposed?: PublicationManifest | null,
  proposedAssetIds?: ReadonlyMap<string, string>,
) {
  const projects = proposed?.projects ?? readyProjects(draft);
  const reviewProjects = draft.projects.length - projects.length;
  const profile = publicProfile(draft);
  const mapping = proposedAssetIds ?? knownAssets(draft, published);
  const compared = projects.map(({ beforeAfter, ...project }) => {
    const resolve = (id: string) => mapping.get(id) ?? `local:${id}`;
    const before = beforeAfter && resolve(beforeAfter.before);
    const after = beforeAfter && resolve(beforeAfter.after);
    return {
      ...project,
      assetIds: [...new Set(project.assetIds.map(resolve))],
      ...(before && after && before !== after
        ? { beforeAfter: { before, after } }
        : {}),
    };
  });
  const byProject = new Map(compared.map((project) => [project.id, project]));
  const removedProjects: { id: string; title: string }[] = [];
  const removedPhotos: {
    projectId: string;
    title: string;
    assetIds: string[];
  }[] = [];
  let comparisonAvailable = published !== undefined;
  for (const { id, title, assetIds } of published?.projects ?? []) {
    const next = byProject.get(id);
    if (!next) removedProjects.push({ id, title });
    const missing = assetIds.filter((asset) => !next?.assetIds.includes(asset));
    if (!missing.length) continue;
    if (next?.assetIds.some((asset) => asset.startsWith("local:"))) {
      comparisonAvailable = false;
      continue;
    }
    removedPhotos.push({ projectId: id, title, assetIds: missing });
  }
  const comparable = manifestSchema.safeParse({
    ...profile,
    projects: compared,
  });
  const contactChanged =
    published != null && published.contact !== profile.contact;
  const counts = publicCounts({ projects: compared });
  return {
    readyProjects: counts.projects,
    reviewProjects,
    photos: counts.photos,
    comparisonAvailable,
    hasUnpublishedChanges:
      published === undefined
        ? false
        : published === null
          ? Boolean(
              draft.projects.length ||
              profile.displayName ||
              profile.serviceArea ||
              profile.contact,
            )
          : Boolean(
              reviewProjects ||
              !comparable.success ||
              JSON.stringify(comparable.data) !==
                JSON.stringify(manifestSchema.parse(published)),
            ),
    removedProjects,
    removedPhotos,
    contactChanged,
  };
}

export function restorePublishedDraft(
  portfolioSlug: string,
  manifest: PublicationManifest,
  previewByAsset: ReadonlyMap<string, string>,
): DraftState {
  const draft = createDraft(portfolioSlug, manifest.language);
  const photoIds = new Set<string>();
  const projects = manifest.projects.map(
    ({ assetIds, beforeAfter, ...project }) => {
      const ids = new Map<string, string>();
      for (const assetId of assetIds) {
        const preview = previewByAsset.get(assetId);
        if (!preview) throw new Error("A published photo is unavailable.");
        // A shared public asset needs a separate editable photo in each group.
        const id = photoIds.has(assetId) ? crypto.randomUUID() : assetId;
        photoIds.add(id);
        ids.set(assetId, id);
        draft.photos.push({
          id,
          name: project.title,
          preview,
          sha256: assetId,
          private: false,
          sourceAsset: { portfolioSlug, assetId },
        });
      }
      const selected = [...ids.values()];
      return {
        ...makeProject(project.id),
        ...project,
        date: project.date ?? "",
        photoIds: selected,
        publicIds: selected,
        before: beforeAfter ? (ids.get(beforeAfter.before) ?? "") : "",
        after: beforeAfter ? (ids.get(beforeAfter.after) ?? "") : "",
        confirmedPair: Boolean(beforeAfter),
      };
    },
  );
  return {
    ...draft,
    projects,
    demo: Boolean(manifest.demo),
    profile: {
      displayName: manifest.displayName,
      serviceArea: manifest.serviceArea,
      contact: manifest.contact ?? "",
    },
  };
}
