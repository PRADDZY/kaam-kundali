import type { DraftState } from "./draft";

function openDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("kaam-kundali-drafts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function loadDraft(): Promise<DraftState | undefined> {
  const database = await openDraftDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database
        .transaction("drafts")
        .objectStore("drafts")
        .get("current");
      request.onerror = () => reject(request.error);
      request.onsuccess = () =>
        resolve(request.result as DraftState | undefined);
    });
  } finally {
    database.close();
  }
}

export async function saveDraft(draft: DraftState) {
  const database = await openDraftDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("drafts", "readwrite");
      const store = transaction.objectStore("drafts");
      if (
        !draft.photos.length &&
        !draft.projects.length &&
        !Object.values(draft.profile).some(Boolean)
      ) {
        store.delete("current");
      } else {
        store.put(draft, "current");
      }
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
