import type { PublicationManifest } from "@/lib/domain/publication";
import {
  ApiError,
  getOwner,
  getPublication,
  getPublicationAsset,
  postOwnerJson,
  requestOwnerJson,
  type OwnerState,
} from "./api";
import { editProject, type DraftState } from "./draft";
import { publicationImage } from "./photos";
import {
  mapManifestAssets,
  restorePublishedDraft,
  reusableAssetId,
} from "./publication-draft";

// The draft revision ties the preview to the reviewed edits. The owner and
// hosted revisions prevent a delayed publish from overwriting newer public state.
export interface PublicationAttempt {
  draftId: string;
  revision: number;
  owner: OwnerState;
  proposal: PublicationManifest;
  key: string;
  staged: Map<string, string>;
}

export function createPublicationAttempt(
  draft: DraftState,
  owner: OwnerState,
  proposal: PublicationManifest,
  previous?: PublicationAttempt,
): PublicationAttempt {
  const selected = new Set(
    proposal.projects.flatMap(({ assetIds }) => assetIds),
  );
  const staged = new Map<string, string>();
  if (
    previous?.draftId === draft.draftId &&
    previous.owner.slug === owner.slug &&
    previous.owner.stateRevision === owner.stateRevision &&
    previous.owner.version === owner.version
  ) {
    for (const [local, stored] of previous.staged) {
      if (selected.has(local)) staged.set(local, stored);
    }
  }
  return {
    draftId: draft.draftId,
    revision: draft.revision,
    owner,
    proposal,
    key: crypto.randomUUID(),
    staged,
  };
}

export function reviewCollapsedComparisons(
  draft: DraftState,
  projects: string[],
) {
  return projects.reduce(
    (source, id) =>
      editProject(source, id, { before: "", after: "", confirmedPair: false }),
    draft,
  );
}

export function matchesPublicationAttempt(
  attempt: PublicationAttempt,
  draft: DraftState,
  owner: OwnerState | null,
) {
  if (!owner) return false;
  return (
    attempt.draftId === draft.draftId &&
    attempt.revision === draft.revision &&
    attempt.owner.slug === draft.portfolioSlug &&
    attempt.owner.slug === owner.slug &&
    attempt.owner.version === owner.version &&
    attempt.owner.stateRevision === owner.stateRevision
  );
}

export async function preparePublication(
  attempt: PublicationAttempt,
  draft: DraftState,
  latest: PublicationManifest | null | undefined,
  signal: AbortSignal,
) {
  const selected = new Set(
    attempt.proposal.projects.flatMap((project) => project.assetIds),
  );
  const photos = new Map(draft.photos.map((photo) => [photo.id, photo]));
  for (const id of selected) {
    signal.throwIfAborted();
    if (attempt.staged.has(id)) continue;
    const reusable = reusableAssetId(draft, id, latest);
    if (reusable) {
      attempt.staged.set(id, reusable);
      continue;
    }
    const photo = photos.get(id);
    if (!photo) throw new Error("Review references a missing photo");
    const blob = await publicationImage(photo.preview);
    signal.throwIfAborted();
    const { assetId } = await requestOwnerJson<{ assetId: string }>(
      "/api/assets",
      attempt.owner.slug,
      {
        method: "POST",
        headers: { "content-type": blob.type },
        body: blob,
        signal,
      },
    );
    signal.throwIfAborted();
    attempt.staged.set(id, assetId);
  }
  return mapManifestAssets(attempt.proposal, attempt.staged);
}

export function submitPublication(
  { owner, key }: PublicationAttempt,
  manifest: PublicationManifest,
  signal: AbortSignal,
) {
  return postOwnerJson<OwnerState>(
    "/api/publish",
    owner.slug,
    {
      expectedVersion: owner.version,
      expectedStateRevision: owner.stateRevision,
      idempotencyKey: key,
      manifest,
    },
    signal,
  );
}

function readPreview(blob: Blob) {
  if (!["image/jpeg", "image/webp"].includes(blob.type) || !blob.size)
    throw new Error("Unavailable publication photo");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Unavailable publication photo"));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function restorePublication(
  owner: OwnerState,
  signal: AbortSignal,
) {
  const latest = await getPublication(owner.slug, signal);
  if (
    latest.version !== owner.version ||
    latest.stateRevision !== owner.stateRevision
  )
    throw new ApiError(409, "VERSION_CONFLICT");
  if (!latest.manifest) throw new Error("There is no publication to restore");
  const assetIds = new Set(
    latest.manifest.projects.flatMap(({ assetIds }) => assetIds),
  );
  const previews = new Map<string, string>();
  for (const asset of assetIds) {
    signal.throwIfAborted();
    previews.set(
      asset,
      await readPreview(await getPublicationAsset(owner, asset, signal)),
    );
  }
  signal.throwIfAborted();
  const current = await getOwner(signal, owner.slug);
  if (
    current.version !== owner.version ||
    current.stateRevision !== owner.stateRevision
  )
    throw new ApiError(409, "VERSION_CONFLICT");
  return restorePublishedDraft(owner.slug, latest.manifest, previews);
}
