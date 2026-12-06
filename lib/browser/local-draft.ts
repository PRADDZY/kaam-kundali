import type { Locale } from "@/lib/domain/catalog";
import { createDraft, normalizeSavedDraft, type DraftState } from "./draft";

const storeName = "drafts";
const legacyKey = "current";
const migratedLegacyKey = "legacy:v2";
const claimedLegacyKey = "legacy:claimed";

type LegacyDraft = Pick<
  DraftState,
  "photos" | "projects" | "profile" | "revision" | "demo" | "analysis"
>;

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

function requested<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function openDraftDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open("kaam-kundali-drafts", 1);
  request.onupgradeneeded = () => request.result.createObjectStore(storeName);
  return requested(request);
}

async function transaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const database = await openDraftDatabase();
  try {
    const active = database.transaction(storeName, mode);
    const finished = new Promise<void>((resolve, reject) => {
      active.oncomplete = () => resolve();
      active.onerror = () => reject(active.error);
      active.onabort = () => reject(active.error);
    });
    try {
      const result = await operation(active.objectStore(storeName));
      await finished;
      return result;
    } catch (error) {
      try {
        active.abort();
      } catch {
        // IndexedDB may already have rolled the transaction back.
      }
      await finished.catch(() => {});
      throw error;
    }
  } finally {
    database.close();
  }
}

async function getDraft(store: IDBObjectStore, key: string) {
  const record = (await requested(store.get(key))) as DraftState | undefined;
  return record?.schemaVersion === 2 ? normalizeSavedDraft(record) : undefined;
}

async function activeDraft(store: IDBObjectStore, slug: string | null) {
  const draft = await getDraft(store, activeKey(slug));
  return draft?.portfolioSlug === slug ? draft : undefined;
}

async function legacyDraft(store: IDBObjectStore, language: Locale = "en") {
  if (await requested(store.get(claimedLegacyKey))) return undefined;
  const migrated = await getDraft(store, migratedLegacyKey);
  if (migrated) return migrated;
  const previous = (await requested(store.get(legacyKey))) as
    LegacyDraft | undefined;
  if (!previous) return undefined;
  const draft = normalizeSavedDraft(
    { ...createDraft(null, previous.demo ? "en" : language), ...previous },
    true,
  );
  if (!hasDraftContent(draft)) return undefined;
  store.put(draft, migratedLegacyKey);
  return draft;
}

export async function reconcileDraft(
  portfolioSlug: string | null,
  language: Locale = "en",
) {
  return transaction("readwrite", async (store) => {
    const saved = await activeDraft(store, portfolioSlug);
    const unbound =
      portfolioSlug === null ? undefined : await activeDraft(store, null);
    const legacy = await legacyDraft(store, language);
    const draft = saved ?? createDraft(portfolioSlug, language);
    if (!saved) store.put(draft, activeKey(portfolioSlug));
    return {
      draft,
      hasSavedDraft: Boolean(saved && hasDraftContent(saved)),
      unbound: unbound && hasDraftContent(unbound) ? unbound : undefined,
      legacy,
    };
  });
}

async function archiveDraft(store: IDBObjectStore, draft: DraftState) {
  if (!hasDraftContent(draft)) return;
  const key = archiveKey(draft);
  const archived = await getDraft(store, key);
  if (!archived || archived.revision <= draft.revision) store.put(draft, key);
}

export async function saveDraft(draft: DraftState) {
  const saved = await transaction("readwrite", async (store) => {
    const existing = await activeDraft(store, draft.portfolioSlug);
    if (
      draft.portfolioSlug === null &&
      (await requested(store.get(bindingKey(draft))))
    )
      return false;
    if (existing?.draftId === draft.draftId) {
      if (existing.revision <= draft.revision)
        store.put(draft, activeKey(draft.portfolioSlug));
      return true;
    }
    if (existing || (await getDraft(store, archiveKey(draft)))) {
      await archiveDraft(store, draft);
      return false;
    }
    store.put(draft, activeKey(draft.portfolioSlug));
    return true;
  });
  if (!saved) throw new Error("A different local draft is active.");
}

async function archiveCurrentDraft(store: IDBObjectStore, current: DraftState) {
  const existing = await activeDraft(store, current.portfolioSlug);
  if (existing && existing.draftId !== current.draftId)
    throw new Error("A different local draft is active.");
  await archiveDraft(
    store,
    existing && existing.revision > current.revision ? existing : current,
  );
}

export async function replaceDraft(
  current: DraftState,
  replacement: DraftState,
) {
  if (
    current.portfolioSlug !== replacement.portfolioSlug ||
    current.draftId === replacement.draftId
  )
    throw new Error("Review the local draft before replacing it.");
  await transaction("readwrite", async (store) => {
    await archiveCurrentDraft(store, current);
    store.put(replacement, activeKey(replacement.portfolioSlug));
  });
}

export async function associateDraft(draft: DraftState, portfolioSlug: string) {
  if (draft.portfolioSlug !== null)
    throw new Error("This draft already belongs to a portfolio.");
  return transaction("readwrite", async (store) => {
    const target = await activeDraft(store, portfolioSlug);
    if (target?.draftId === draft.draftId) return target;
    if (await requested(store.get(bindingKey(draft))))
      throw new Error("This draft already belongs to a portfolio.");
    const current = await activeDraft(store, null);
    const legacy = await getDraft(store, migratedLegacyKey);
    const isLegacy =
      legacy?.draftId === draft.draftId &&
      !(await requested(store.get(claimedLegacyKey)));
    if (current && current.draftId !== draft.draftId && !isLegacy)
      throw new Error("A different unbound draft is active.");
    const source =
      current?.draftId === draft.draftId && current.revision > draft.revision
        ? current
        : draft;
    const bound = { ...source, portfolioSlug, revision: source.revision + 1 };
    if (target) await archiveDraft(store, target);
    if (isLegacy) store.put(true, claimedLegacyKey);
    if (current?.draftId === draft.draftId) store.delete(activeKey(null));
    store.put(portfolioSlug, bindingKey(draft));
    store.put(bound, activeKey(portfolioSlug));
    return bound;
  });
}

export async function adoptLegacyDraft(draft: DraftState) {
  return transaction("readwrite", async (store) => {
    const legacy = await legacyDraft(store);
    if (!legacy || draft.draftId !== legacy.draftId)
      throw new Error("This legacy draft is unavailable.");
    const existing = await activeDraft(store, null);
    if (existing) await archiveDraft(store, existing);
    store.put(legacy, activeKey(null));
    store.put(true, claimedLegacyKey);
    return legacy;
  });
}

export async function listArchivedDrafts(portfolioSlug: string | null) {
  return transaction("readonly", async (store) => {
    const prefix = archivePrefix(portfolioSlug);
    const records = (await requested(
      store.getAll(IDBKeyRange.bound(prefix, prefix + "\uffff")),
    )) as DraftState[];
    return records
      .filter(
        (draft) =>
          draft.schemaVersion === 2 && draft.portfolioSlug === portfolioSlug,
      )
      .map((draft) => normalizeSavedDraft(draft));
  });
}

export async function restoreArchivedDraft(
  current: DraftState,
  draftId: string,
) {
  return transaction("readwrite", async (store) => {
    const key = archivePrefix(current.portfolioSlug) + draftId;
    const saved = await getDraft(store, key);
    if (!saved || saved.portfolioSlug !== current.portfolioSlug)
      throw new Error("This archived draft is unavailable.");
    await archiveCurrentDraft(store, current);
    const restored = { ...saved, revision: saved.revision + 1 };
    store.delete(key);
    store.put(restored, activeKey(current.portfolioSlug));
    return restored;
  });
}
