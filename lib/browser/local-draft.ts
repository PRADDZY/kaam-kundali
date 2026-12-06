import type { Locale } from "@/lib/domain/catalog";
import { createDraft, normalizeSavedDraft, type DraftState } from "./draft";

import { transaction, requested } from "./draft-database";

const legacyKey = "current";
const migratedLegacyKey = "legacy:v2";
const claimedLegacyKey = "legacy:claimed";

// An edit revision tracks changes within a draft. Two tabs can reach the same
// revision, so each committed snapshot has its own local generation.
export type SavedDraft = DraftState & { localGeneration: string };

// Both results are durable. A conflict preserves the losing edit in its own
// archive. A storage failure rejects so the editor can retain its in-memory copy.
export type DraftWrite =
  | { status: "saved"; draft: SavedDraft }
  | { status: "conflict"; preserved: SavedDraft };

export class DraftSourceChanged extends Error {}

function scope(slug: string | null) {
  return slug === null ? "unbound" : `portfolio:${slug}`;
}
function activeKey(slug: string | null) {
  return `active:${scope(slug)}`;
}
function archivePrefix(slug: string | null) {
  return `archive:${scope(slug)}:`;
}
function archiveKey(draft: DraftState) {
  return archivePrefix(draft.portfolioSlug) + draft.draftId;
}
function bindingKey(draft: DraftState) {
  return `bound:${draft.draftId}`;
}

export function hasDraftContent(draft: DraftState) {
  return Boolean(
    draft.photos.length ||
    draft.projects.length ||
    Object.values(draft.profile).some(Boolean),
  );
}

function normalizeRecord(record: SavedDraft): SavedDraft {
  return {
    ...normalizeSavedDraft(record),
    localGeneration:
      record.localGeneration ?? `v1:${record.draftId}:${record.revision}`,
  };
}

async function getDraft(store: IDBObjectStore, key: string) {
  const record = (await requested(store.get(key))) as SavedDraft | undefined;
  return record?.schemaVersion === 2 ? normalizeRecord(record) : undefined;
}

function putDraft(
  store: IDBObjectStore,
  key: string,
  draft: DraftState,
): SavedDraft {
  const saved = { ...draft, localGeneration: crypto.randomUUID() };
  store.put(saved, key);
  return saved;
}

async function activeDraft(store: IDBObjectStore, slug: string | null) {
  const draft = await getDraft(store, activeKey(slug));
  return draft?.portfolioSlug === slug ? draft : undefined;
}

function matches(
  saved: SavedDraft | undefined,
  expected: SavedDraft | undefined,
) {
  return (
    saved?.draftId === expected?.draftId &&
    saved?.localGeneration === expected?.localGeneration
  );
}

async function legacyDraft(store: IDBObjectStore, language: Locale) {
  if (await requested(store.get(claimedLegacyKey))) return undefined;
  const migrated = await getDraft(store, migratedLegacyKey);
  if (migrated) return migrated;
  const previous = (await requested(store.get(legacyKey))) as
    | Pick<
        DraftState,
        "photos" | "projects" | "profile" | "revision" | "demo" | "analysis"
      >
    | undefined;
  if (!previous) return undefined;
  const draft = normalizeSavedDraft(
    { ...createDraft(null, previous.demo ? "en" : language), ...previous },
    true,
  );
  if (hasDraftContent(draft)) return putDraft(store, migratedLegacyKey, draft);
}

export async function reconcileDraft(
  portfolioSlug: string | null,
  language: Locale = "en",
) {
  return transaction("readwrite", async (store) => {
    const saved = await activeDraft(store, portfolioSlug);
    let unbound =
      portfolioSlug === null ? undefined : await activeDraft(store, null);
    if (portfolioSlug !== null && (!unbound || !hasDraftContent(unbound))) {
      const prefix = archivePrefix(null);
      const key = await requested(
        store.getKey(IDBKeyRange.bound(prefix, prefix + "\uffff")),
      );
      if (typeof key === "string") unbound = await getDraft(store, key);
    }
    const legacy = await legacyDraft(store, language);
    const draft =
      saved ??
      putDraft(
        store,
        activeKey(portfolioSlug),
        createDraft(portfolioSlug, language),
      );
    return {
      draft,
      hasSavedDraft: Boolean(saved && hasDraftContent(saved)),
      unbound: unbound && hasDraftContent(unbound) ? unbound : undefined,
      legacy,
    };
  });
}

async function archive(store: IDBObjectStore, draft: DraftState) {
  if (!hasDraftContent(draft)) return;
  const copy =
    (await requested(store.getKey(archiveKey(draft)))) === undefined
      ? draft
      : { ...draft, draftId: crypto.randomUUID() };
  putDraft(store, archiveKey(copy), copy);
}

function preserve(store: IDBObjectStore, draft: DraftState): DraftWrite {
  const copy = { ...draft, draftId: crypto.randomUUID() };
  return {
    status: "conflict",
    preserved: putDraft(store, archiveKey(copy), copy),
  };
}

export function saveDraft(
  draft: DraftState,
  expected: SavedDraft | undefined,
  dirty: boolean,
  preserved?: SavedDraft,
): Promise<DraftWrite> {
  return transaction("readwrite", async (store) => {
    if (preserved) {
      const copy = await getDraft(store, archiveKey(preserved));
      if (!matches(copy, preserved)) return preserve(store, draft);
      return {
        status: "conflict",
        preserved: putDraft(store, archiveKey(preserved), {
          ...draft,
          draftId: preserved.draftId,
        }),
      };
    }
    const existing = await activeDraft(store, draft.portfolioSlug);
    const bound =
      draft.portfolioSlug === null &&
      (await requested(store.get(bindingKey(draft))));
    if (bound || !matches(existing, expected)) return preserve(store, draft);
    const saved =
      !dirty && existing
        ? existing
        : putDraft(store, activeKey(draft.portfolioSlug), draft);
    return { status: "saved", draft: saved };
  });
}

async function replaceActive(
  store: IDBObjectStore,
  current: SavedDraft,
  replacement: DraftState,
): Promise<DraftWrite> {
  if (
    replacement.portfolioSlug !== current.portfolioSlug ||
    replacement.draftId === current.draftId
  )
    throw new Error("Review the local draft before replacing it.");
  if (!matches(await activeDraft(store, current.portfolioSlug), current))
    return preserve(store, current);
  await archive(store, current);
  return {
    status: "saved",
    draft: putDraft(store, activeKey(current.portfolioSlug), replacement),
  };
}

export function replaceDraft(current: SavedDraft, replacement: DraftState) {
  return transaction("readwrite", (store) =>
    replaceActive(store, current, replacement),
  );
}

// Validate both sides before binding. An obsolete unbound edit stays on its original side.
export function associateDraft(
  candidate: SavedDraft,
  slug: string,
  destination?: SavedDraft,
): Promise<DraftWrite> {
  if (candidate.portfolioSlug !== null)
    throw new Error("This draft already belongs to a portfolio.");
  return transaction("readwrite", async (store) => {
    const target = await activeDraft(store, slug);
    if (destination && !matches(target, destination))
      return preserve(store, destination);
    if (!destination && target && hasDraftContent(target))
      throw new DraftSourceChanged();
    const sourceKey = await candidateKey(store, candidate);
    if (!sourceKey) {
      if (destination) throw new DraftSourceChanged();
      return preserve(store, candidate);
    }
    if (target) await archive(store, target);
    if (sourceKey === migratedLegacyKey) store.put(true, claimedLegacyKey);
    else store.delete(sourceKey);
    store.put(slug, bindingKey(candidate));
    const bound = {
      ...candidate,
      portfolioSlug: slug,
      revision: candidate.revision + 1,
    };
    return { status: "saved", draft: putDraft(store, activeKey(slug), bound) };
  });
}

async function candidateKey(store: IDBObjectStore, candidate: SavedDraft) {
  if (await requested(store.get(bindingKey(candidate)))) return undefined;
  for (const key of [
    activeKey(null),
    archiveKey(candidate),
    migratedLegacyKey,
  ]) {
    if (matches(await getDraft(store, key), candidate)) {
      if (
        key === migratedLegacyKey &&
        (await requested(store.get(claimedLegacyKey)))
      )
        return undefined;
      return key;
    }
  }
}

export function adoptLegacyDraft(
  current: SavedDraft,
  candidate: SavedDraft,
): Promise<DraftWrite> {
  return transaction("readwrite", async (store) => {
    if ((await candidateKey(store, candidate)) !== migratedLegacyKey)
      throw new DraftSourceChanged();
    const result = await replaceActive(store, current, candidate);
    if (result.status === "saved") store.put(true, claimedLegacyKey);
    return result;
  });
}

export async function listArchivedDrafts(portfolioSlug: string | null) {
  return transaction("readonly", async (store) => {
    const prefix = archivePrefix(portfolioSlug);
    const records = (await requested(
      store.getAll(IDBKeyRange.bound(prefix, prefix + "\uffff")),
    )) as SavedDraft[];
    return records
      .filter(
        (draft) =>
          draft.schemaVersion === 2 && draft.portfolioSlug === portfolioSlug,
      )
      .map(normalizeRecord);
  });
}

export function restoreArchivedDraft(
  current: SavedDraft,
  candidate: SavedDraft,
): Promise<DraftWrite> {
  return transaction("readwrite", async (store) => {
    const key = archiveKey(candidate);
    const saved = await getDraft(store, key);
    if (
      !saved ||
      saved.portfolioSlug !== current.portfolioSlug ||
      !matches(saved, candidate)
    )
      throw new DraftSourceChanged();
    const result = await replaceActive(store, current, {
      ...saved,
      revision: saved.revision + 1,
    });
    if (result.status === "saved") store.delete(key);
    return result;
  });
}
