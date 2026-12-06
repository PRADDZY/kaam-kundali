const storeName = "drafts";
const upgradeReady = new EventTarget();
let upgradeBlocked = false;

export class UpgradeBlocked extends Error {}

export function onDraftUpgradeReady(callback: () => void) {
  upgradeReady.addEventListener("ready", callback);
  return () => upgradeReady.removeEventListener("ready", callback);
}

export function requested<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function openDraftDatabase(): Promise<IDBDatabase> {
  // Subsequent opens queue behind a blocked upgrade and receive no blocked event.
  if (upgradeBlocked) return Promise.reject(new UpgradeBlocked());
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("kaam-kundali-drafts", 2);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      upgradeBlocked = true;
      reject(new UpgradeBlocked("Close older tabs and retry saving."));
    };
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName))
        request.result.createObjectStore(storeName);
    };
    request.onerror = () => {
      if (blocked) upgradeBlocked = false;
      reject(request.error);
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      if (blocked) {
        database.close();
        upgradeBlocked = false;
        upgradeReady.dispatchEvent(new Event("ready"));
      } else resolve(database);
    };
  });
}

export async function transaction<T>(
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
