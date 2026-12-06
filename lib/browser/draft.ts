import type { Suggestion } from "@/lib/ai/contracts";
import { projectSchema } from "@/lib/domain/publication";
import {
  CATEGORY_TAGS,
  type Category,
  type ContributionRole,
  type Locale,
} from "@/lib/domain/catalog";

export interface DraftPhoto {
  id: string;
  name: string;
  sha256: string;
  preview: string;
  date?: string;
  private: boolean;
  suggestion?: Suggestion;
  suggestionLanguage?: Locale;
  placementEdited?: boolean;
  sourceAsset?: { portfolioSlug: string; assetId: string };
}

export interface DraftProject {
  id: string;
  title: string;
  description: string;
  role: ContributionRole | "";
  category: Category;
  tags: string[];
  photoIds: string[];
  publicIds: string[];
  date: string;
  before: string;
  after: string;
  confirmedPair: boolean;
  canShare: boolean;
  approved: boolean;
}

export interface Profile {
  displayName: string;
  serviceArea: string;
  contact: string;
}

export interface DraftState {
  draftId: string;
  schemaVersion: 2;
  portfolioSlug: string | null;
  language: Locale;
  assetMapping?: Record<string, string>;
  photos: DraftPhoto[];
  projects: DraftProject[];
  profile: Profile;
  revision: number;
  demo: boolean;
  analysis: "sample" | "live" | null;
}

export function createDraft(
  portfolioSlug: string | null = null,
  language: Locale = "en",
): DraftState {
  return {
    draftId: crypto.randomUUID(),
    schemaVersion: 2,
    portfolioSlug,
    language,
    photos: [],
    projects: [],
    profile: { displayName: "", serviceArea: "", contact: "" },
    revision: 0,
    demo: false,
    analysis: null,
  };
}

export function makeProject(id = crypto.randomUUID()): DraftProject {
  return {
    id,
    title: "",
    description: "",
    role: "",
    category: "other",
    tags: [],
    photoIds: [],
    publicIds: [],
    date: "",
    before: "",
    after: "",
    confirmedPair: false,
    canShare: false,
    approved: false,
  };
}

export type ProjectChanges = Partial<Omit<DraftProject, "id" | "approved">>;

export function photoIdentity(photo: DraftPhoto): string {
  return photo.sourceAsset
    ? `asset:${photo.sourceAsset.portfolioSlug}:${photo.sourceAsset.assetId}`
    : `original:${photo.sha256}`;
}

function normalizeProject(
  project: DraftProject,
  photos: DraftPhoto[],
  previous = project,
): DraftProject {
  const available = new Set(
    photos.filter(({ private: hidden }) => !hidden).map(({ id }) => id),
  );
  const photoIds = [...new Set(project.photoIds)].filter((id) =>
    available.has(id),
  );
  const publicIds = [...new Set(project.publicIds)].filter((id) =>
    photoIds.includes(id),
  );
  const pairLostPhoto = [
    previous.before,
    previous.after,
    project.before,
    project.after,
  ].some((id) => id && !publicIds.includes(id));
  const before = pairLostPhoto ? "" : project.before;
  const after = pairLostPhoto ? "" : project.after;
  const pair = {
    ...project,
    photoIds,
    publicIds,
    before,
    after,
    confirmedPair:
      !pairLostPhoto &&
      before === previous.before &&
      after === previous.after &&
      project.confirmedPair,
  };
  const confirmedPair = isConfirmedPair(pair, photos);
  return {
    ...pair,
    confirmedPair,
    approved:
      project.approved &&
      !pairLostPhoto &&
      photoIds.length === project.photoIds.length &&
      publicIds.length === project.publicIds.length &&
      isReviewable(pair, photos),
  };
}

export function normalizeSavedDraft(
  draft: DraftState,
  legacy = false,
): DraftState {
  return {
    ...draft,
    projects: draft.projects.map((project) => {
      const normalized = normalizeProject(project, draft.photos);
      // Earlier versions stored the remaining half after removing a comparison photo.
      if (
        legacy &&
        normalized.publicIds.length < 2 &&
        (normalized.before || normalized.after)
      ) {
        return {
          ...normalized,
          before: "",
          after: "",
          confirmedPair: false,
          approved: false,
        };
      }
      return normalized;
    }),
  };
}

// Edits invalidate the affected project's approval because it covers one reviewed snapshot.
export function editProject(
  draft: DraftState,
  id: string,
  changes: ProjectChanges,
): DraftState {
  return {
    ...draft,
    revision: draft.revision + 1,
    projects: draft.projects.map((project) =>
      project.id === id
        ? normalizeProject(
            { ...project, ...changes, approved: false },
            draft.photos,
            project,
          )
        : project,
    ),
  };
}

export type ReviewField =
  "title" | "description" | "role" | "publicIds" | "pair" | "canShare";

export function projectReviewIssues(
  project: DraftProject,
  photos: DraftPhoto[],
): ReviewField[] {
  const issues: ReviewField[] = [];
  if (!projectSchema.shape.title.safeParse(project.title).success)
    issues.push("title");
  if (!projectSchema.shape.description.safeParse(project.description).success)
    issues.push("description");
  if (!projectSchema.shape.role.safeParse(project.role).success)
    issues.push("role");
  const available = new Set(
    photos
      .filter((photo) => !photo.private && project.photoIds.includes(photo.id))
      .map((photo) => photo.id),
  );
  if (
    !project.publicIds.length ||
    project.publicIds.some((id) => !available.has(id))
  )
    issues.push("publicIds");
  if ((project.before || project.after) && !isConfirmedPair(project, photos))
    issues.push("pair");
  if (!project.canShare) issues.push("canShare");
  return issues;
}

export function isReviewable(project: DraftProject, photos: DraftPhoto[]) {
  return projectReviewIssues(project, photos).length === 0;
}

export function isConfirmedPair(project: DraftProject, photos: DraftPhoto[]) {
  if (
    !project.confirmedPair ||
    !project.publicIds.includes(project.before) ||
    !project.publicIds.includes(project.after)
  )
    return false;
  const before = photos.find(({ id }) => id === project.before);
  const after = photos.find(({ id }) => id === project.after);
  return Boolean(
    before &&
    after &&
    !before.private &&
    !after.private &&
    photoIdentity(before) !== photoIdentity(after),
  );
}

export function markApproved(draft: DraftState, id: string): DraftState {
  return {
    ...draft,
    revision: draft.revision + 1,
    projects: draft.projects.map((project) =>
      project.id === id && isReviewable(project, draft.photos)
        ? { ...project, approved: true }
        : project,
    ),
  };
}

export function groupPhoto(
  draft: DraftState,
  photoId: string,
  target: string | null,
): DraftState {
  if (
    !draft.photos.some((photo) => photo.id === photoId && !photo.private) ||
    (target && !draft.projects.some((project) => project.id === target)) ||
    draft.projects.find((project) => project.photoIds.includes(photoId))?.id ===
      target
  )
    return draft;
  const previous = draft.projects.find((project) =>
    project.photoIds.includes(photoId),
  );
  const withoutPhoto = previous
    ? editProject(draft, previous.id, {
        photoIds: previous.photoIds.filter((id) => id !== photoId),
        publicIds: previous.publicIds.filter((id) => id !== photoId),
      })
    : draft;
  const next = withoutPhoto.projects.find((project) => project.id === target);
  const changed = next
    ? editProject(withoutPhoto, next.id, {
        photoIds: [...next.photoIds, photoId],
      })
    : withoutPhoto;
  if (changed === draft) return draft;
  return {
    ...changed,
    photos: changed.photos.map((photo) =>
      photo.id === photoId ? { ...photo, placementEdited: true } : photo,
    ),
  };
}

export function updatePhoto(
  draft: DraftState,
  photoId: string,
  action: "private" | "restore" | "remove",
): DraftState {
  const next = action === "restore" ? draft : groupPhoto(draft, photoId, null);
  return {
    ...next,
    revision: next.revision + 1,
    photos:
      action === "remove"
        ? next.photos.filter((photo) => photo.id !== photoId)
        : next.photos.map((photo) =>
            photo.id === photoId
              ? { ...photo, private: action === "private" }
              : photo,
          ),
  };
}

export function removeProject(draft: DraftState, id: string): DraftState {
  const removed = draft.projects.find((project) => project.id === id);
  if (!removed) return draft;
  return {
    ...draft,
    revision: draft.revision + 1,
    projects: draft.projects.filter((project) => project.id !== id),
    photos: draft.photos.map((photo) =>
      removed.photoIds.includes(photo.id)
        ? { ...photo, placementEdited: true }
        : photo,
    ),
  };
}

export function combineProjects(
  draft: DraftState,
  sourceId: string,
  targetId: string,
): DraftState {
  const source = draft.projects.find((project) => project.id === sourceId);
  if (
    !source ||
    sourceId === targetId ||
    !draft.projects.some(({ id }) => id === targetId)
  )
    return draft;
  return removeProject(
    source.photoIds.reduce(
      (next, photoId) => groupPhoto(next, photoId, targetId),
      draft,
    ),
    sourceId,
  );
}

export function splitProject(
  draft: DraftState,
  sourceId: string,
  photoIds: readonly string[],
): DraftState {
  const source = draft.projects.find((item) => item.id === sourceId);
  if (!source || !photoIds.length) return draft;
  const selected = new Set(photoIds);
  const members = new Set(
    draft.photos
      .filter((photo) => !photo.private && source.photoIds.includes(photo.id))
      .map((photo) => photo.id),
  );
  if (
    selected.size !== photoIds.length ||
    selected.size >= members.size ||
    photoIds.some((id) => !members.has(id)) ||
    draft.projects.some(
      (item) => item !== source && item.photoIds.some((id) => selected.has(id)),
    )
  )
    return draft;
  const project = makeProject();
  const next = {
    ...draft,
    projects: [...draft.projects, project],
    revision: draft.revision + 1,
  };
  return photoIds.reduce(
    (current, photoId) => groupPhoto(current, photoId, project.id),
    next,
  );
}

export function applySuggestions(
  draft: DraftState,
  expectedRevision: number,
  suggestions: Suggestion[],
  source: "sample" | "live" = "live",
): DraftState {
  if (draft.revision !== expectedRevision) return draft;
  const byPhoto = new Map(
    suggestions.map((suggestion) => [suggestion.id, suggestion]),
  );
  const assigned = new Set(
    draft.projects.flatMap((project) => project.photoIds),
  );
  const byGroup = new Map<string, DraftProject>();
  const photos = draft.photos.map((photo) => {
    const suggestion = byPhoto.get(photo.id);
    if (
      !suggestion ||
      photo.private ||
      photo.placementEdited ||
      assigned.has(photo.id)
    )
      return photo;
    if (suggestion.groupId && suggestion.disposition === "group") {
      const group = byGroup.get(suggestion.groupId) ?? {
        ...makeProject(),
        title: suggestion.title,
        description: suggestion.caption,
        category: suggestion.category ?? "other",
      };
      group.photoIds.push(photo.id);
      group.tags = [...new Set([...group.tags, ...suggestion.tags])]
        .filter((tag) => CATEGORY_TAGS[group.category].includes(tag))
        .slice(0, 3);
      byGroup.set(suggestion.groupId, group);
    }
    return {
      ...photo,
      suggestion,
      suggestionLanguage: source === "sample" ? "en" : draft.language,
    };
  });
  return {
    ...draft,
    revision: draft.revision + 1,
    photos,
    projects: [...draft.projects, ...byGroup.values()],
    analysis: source,
  };
}

export function repeatedIds(photos: DraftPhoto[]): Set<string> {
  const hashes = new Set<string>();
  const repeated = new Set<string>();
  for (const photo of photos) {
    const identity = photoIdentity(photo);
    if (hashes.has(identity)) repeated.add(photo.id);
    hashes.add(identity);
  }
  return repeated;
}
