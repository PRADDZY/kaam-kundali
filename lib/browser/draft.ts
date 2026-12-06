import type { Suggestion } from "@/lib/ai/contracts";
import type { Category, ContributionRole } from "@/lib/domain/catalog";

export interface DraftPhoto {
  id: string;
  name: string;
  sha256: string;
  preview: string;
  date?: string;
  private: boolean;
  suggestion?: Suggestion;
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
  photos: DraftPhoto[];
  projects: DraftProject[];
  profile: Profile;
  revision: number;
  demo: boolean;
  analysis: "sample" | "live" | null;
}

export const emptyDraft: DraftState = {
  photos: [],
  projects: [],
  profile: { displayName: "", serviceArea: "", contact: "" },
  revision: 0,
  demo: false,
  analysis: null,
};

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

type ProjectChanges = Partial<Omit<DraftProject, "id" | "approved">>;

export function editProject(
  draft: DraftState,
  id: string,
  changes: ProjectChanges,
): DraftState {
  return {
    ...draft,
    revision: draft.revision + 1,
    projects: draft.projects.map((project) => {
      if (project.id !== id) return project;
      const next = { ...project, ...changes, approved: false };
      const before = next.publicIds.includes(next.before) ? next.before : "";
      const after = next.publicIds.includes(next.after) ? next.after : "";
      return {
        ...next,
        before,
        after,
        confirmedPair:
          before === project.before &&
          after === project.after &&
          next.confirmedPair,
      };
    }),
  };
}

export function isReviewable(project: DraftProject) {
  const pairIsValid =
    (!project.before && !project.after) || isConfirmedPair(project);
  return Boolean(
    project.title.trim() &&
    project.description.trim() &&
    project.role &&
    project.canShare &&
    project.publicIds.length &&
    pairIsValid,
  );
}

export function isConfirmedPair(project: DraftProject) {
  return Boolean(
    project.before &&
    project.after &&
    project.before !== project.after &&
    project.confirmedPair,
  );
}

export function markApproved(draft: DraftState, id: string): DraftState {
  return {
    ...draft,
    revision: draft.revision + 1,
    projects: draft.projects.map((project) =>
      project.id === id && isReviewable(project)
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
  return next
    ? editProject(withoutPhoto, next.id, {
        photoIds: [...next.photoIds, photoId],
      })
    : withoutPhoto;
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
  return {
    ...draft,
    revision: draft.revision + 1,
    projects: draft.projects.filter((project) => project.id !== id),
  };
}

export function combineProjects(
  draft: DraftState,
  sourceId: string,
  targetId: string,
): DraftState {
  const source = draft.projects.find((project) => project.id === sourceId);
  if (!source || sourceId === targetId) return draft;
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
  photoIds: string[],
): DraftState {
  if (!photoIds.length) return draft;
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
    if (!suggestion || photo.private || assigned.has(photo.id)) return photo;
    if (suggestion.groupId && suggestion.disposition === "group") {
      const group = byGroup.get(suggestion.groupId) ?? {
        ...makeProject(),
        title: suggestion.title,
        description: suggestion.caption,
        category: suggestion.category ?? "other",
        tags: suggestion.tags,
      };
      group.photoIds.push(photo.id);
      byGroup.set(suggestion.groupId, group);
    }
    return { ...photo, suggestion };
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
  for (const { id, sha256 } of photos) {
    if (hashes.has(sha256)) repeated.add(id);
    hashes.add(sha256);
  }
  return repeated;
}
