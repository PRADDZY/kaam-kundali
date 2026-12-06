import { AI_MAX_BATCH, type Suggestion } from "@/lib/ai/contracts";
import { postJson, type OwnerState } from "./api";
import type { DraftState } from "./draft";
import { aiImage } from "./photos";

export function eligiblePhotos(draft: DraftState) {
  if (draft.demo) return [];
  const assigned = new Set(
    draft.projects.flatMap((project) => project.photoIds),
  );
  return draft.photos.filter(
    (photo) =>
      !photo.private && !photo.placementEdited && !assigned.has(photo.id),
  );
}

type AnalysisContext = {
  draft: DraftState;
  owner: OwnerState | null;
  consent: boolean;
};

type AnalysisOutcome = "applied" | "no-eligible-work" | "stale" | "unverified";

export async function analyzePhotos(
  read: () => AnalysisContext,
  signal: AbortSignal,
  verifyCheckpoint: () => Promise<boolean>,
  apply: (suggestions: Suggestion[], failedNames: string[]) => void,
): Promise<AnalysisOutcome> {
  const { draft: source, owner } = read();
  const candidates = eligiblePhotos(source);
  if (!candidates.length) return "no-eligible-work";
  function stillAllowed() {
    const { draft, owner: active, consent } = read();
    if (
      signal.aborted ||
      !consent ||
      source.draftId !== draft.draftId ||
      source.portfolioSlug !== draft.portfolioSlug ||
      source.revision !== draft.revision ||
      active?.slug !== owner?.slug ||
      active?.version !== owner?.version ||
      active?.stateRevision !== owner?.stateRevision ||
      (active?.slug ?? null) !== draft.portfolioSlug
    )
      return false;
    const eligible = new Set(eligiblePhotos(draft).map(({ id }) => id));
    return candidates.every(({ id }) => eligible.has(id));
  }
  const suggestions: Suggestion[] = [];
  const failed = new Set<string>();
  try {
    for (let start = 0; start < candidates.length; start += AI_MAX_BATCH) {
      const images = [];
      for (const photo of candidates.slice(start, start + AI_MAX_BATCH)) {
        if (!stillAllowed()) return "stale";
        try {
          images.push(await aiImage(photo));
        } catch {
          failed.add(photo.id);
        }
      }
      if (!stillAllowed()) return "stale";
      if (!images.length) continue;
      // Another tab can make photos private while this tab is encoding. Verify
      // its committed generation, then recheck live consent after that await.
      if (!(await verifyCheckpoint().catch(() => false))) return "unverified";
      if (!stillAllowed()) return "stale";
      const result = await postJson<{
        revision: number;
        photos: Suggestion[];
        failedIds?: string[];
      }>(
        "/api/ai/draft",
        {
          consent: true,
          locale: source.language,
          images,
          revision: source.revision,
        },
        signal,
      );
      if (!stillAllowed()) return "stale";
      if (result.revision !== source.revision)
        throw new Error("Mismatched suggestion revision");
      result.failedIds?.forEach((id) => failed.add(id));
      suggestions.push(
        ...result.photos.map((photo) => ({
          ...photo,
          groupId: photo.groupId ? start + "-" + photo.groupId : null,
        })),
      );
    }
  } catch {
    const completed = new Set(suggestions.map(({ id }) => id));
    for (const { id } of candidates) if (!completed.has(id)) failed.add(id);
  }
  if (!stillAllowed()) return "stale";
  if (!(await verifyCheckpoint().catch(() => false))) return "unverified";
  // Applying synchronously after this check leaves no further await for an edit.
  if (!stillAllowed()) return "stale";
  apply(
    suggestions,
    candidates.filter(({ id }) => failed.has(id)).map(({ name }) => name),
  );
  return "applied";
}
