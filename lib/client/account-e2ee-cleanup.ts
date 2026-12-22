import { eraseBrowserChat } from "./chat-store";

/** Remove only this account's browser keys and encrypted local history. */
export async function clearAccountBrowserE2eeData(accountId: string): Promise<void> {
  if (!/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(accountId))
    throw new Error("Invalid account cleanup scope.");
  if (!globalThis.indexedDB) return;
  if (!globalThis.navigator?.locks) throw new Error("Local encrypted data cleanup is unavailable.");
  await eraseBrowserChat(accountId);
  // Left behind by the first version of encrypted chat.
  await navigator.locks.request(`tngo-e2ee:${accountId}`, async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("tngo-e2ee-v1", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("accounts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () =>
        reject(new Error("Local encrypted data cleanup is unavailable."));
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction("accounts", "readwrite");
        transaction.objectStore("accounts").delete(accountId);
        transaction.oncomplete = () => resolve();
        transaction.onerror = transaction.onabort = () =>
          reject(new Error("Local encrypted data cleanup failed."));
      });
    } finally {
      db.close();
    }
  });
}
