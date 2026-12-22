/** Where a browser keeps this account's chat keys and messages.
 *
 * Everything is sealed with an AES-256-GCM key that the browser never hands
 * out, not even to this page. That protects a copy of the files, not a browser
 * someone else is using while signed in. Clearing browser data removes it all. */
import { ChatError, type ChatStore } from "../domain/chat-client";

type Sealed = { nonce: Uint8Array<ArrayBuffer>; data: ArrayBuffer };
const nameOf = (accountId: string) => "tngo-chat:" + accountId;

const unavailable = () => new ChatError("CHAT_STORAGE_UNAVAILABLE");
const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(unavailable());
  });
const finished = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(unavailable());
  });

/** Whether chat was set up in this browser, without setting it up. */
export async function hasBrowserChat(accountId: string) {
  if (!globalThis.indexedDB?.databases) return false;
  return (await indexedDB.databases()).some((db) => db.name === nameOf(accountId));
}

export async function openBrowserChat(
  accountId: string,
): Promise<ChatStore & { close: () => void }> {
  if (!globalThis.indexedDB || !navigator.locks || !globalThis.crypto?.subtle) throw unavailable();
  const name = nameOf(accountId);
  let opening: IDBOpenDBRequest;
  try {
    opening = indexedDB.open(name, 1);
  } catch {
    throw unavailable();
  }
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore("key");
    opening.result.createObjectStore("values");
  };
  const db = await settled(opening);
  // Lets another tab erase everything, for example when the account is deleted.
  db.onversionchange = () => db.close();
  const transaction = (store: string, mode: IDBTransactionMode) => {
    try {
      return db.transaction(store, mode, { durability: "strict" });
    } catch {
      throw unavailable();
    }
  };
  const key = await navigator.locks.request(name + ":key", async () => {
    const existing = await settled<CryptoKey | undefined>(
      transaction("key", "readonly").objectStore("key").get("key"),
    );
    if (existing) return existing;
    const created = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
    const saving = transaction("key", "readwrite");
    saving.objectStore("key").put(created, "key");
    await finished(saving);
    return created;
  });
  // A value sealed for one account and name can't be passed off as another.
  const about = (item: string) => new TextEncoder().encode(accountId + "\0" + item);
  return {
    close: () => db.close(),
    // One tab at a time works on the chats, so two tabs never use a key twice.
    exclusive: (action) => navigator.locks.request(name, action) as ReturnType<typeof action>,
    async read(item) {
      const sealed = await settled<Sealed | undefined>(
        transaction("values", "readonly").objectStore("values").get(item),
      );
      if (!sealed) return null;
      return new Uint8Array(
        await crypto.subtle
          .decrypt(
            { name: "AES-GCM", iv: sealed.nonce, additionalData: about(item) },
            key,
            sealed.data,
          )
          .catch(() => {
            throw new ChatError("CHAT_STORAGE_INVALID");
          }),
      );
    },
    async commit(changes) {
      const sealed = await Promise.all(
        [...changes].map(async ([item, value]): Promise<[string, Sealed | null]> => {
          if (!value) return [item, null];
          const nonce = crypto.getRandomValues(new Uint8Array(12));
          const data = await crypto.subtle.encrypt(
            { name: "AES-GCM", iv: nonce, additionalData: about(item) },
            key,
            value as Uint8Array<ArrayBuffer>,
          );
          return [item, { nonce, data }];
        }),
      );
      const saving = transaction("values", "readwrite"),
        values = saving.objectStore("values");
      for (const [item, value] of sealed)
        if (value) values.put(value, item);
        else values.delete(item);
      await finished(saving);
    },
  };
}

/** Erases this account's keys and messages from this browser. */
export async function eraseBrowserChat(accountId: string) {
  if (!globalThis.indexedDB) return;
  await settled(indexedDB.deleteDatabase(nameOf(accountId)));
}
