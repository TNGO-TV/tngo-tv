/** Where the phone keeps this account's chat keys and messages.
 *
 * Every value is sealed (AES-256-GCM, by the phone's own crypto code) with a key
 * that lives in the phone's key storage (iOS Keychain, Android Keystore) and
 * never leaves this phone, so a backup of the files can't be opened anywhere
 * else. The values sit in a database that
 * stores each step completely or not at all, also when the phone switches off. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { ChatError, type ChatStore } from "../../lib/domain/chat-client.ts";

type Row = { value: Uint8Array };
/** The part of expo-sqlite this uses. */
export type ChatDatabase = {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: (string | Uint8Array)[]): Promise<unknown>;
  getFirstAsync<T>(source: string, params: (string | Uint8Array)[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  closeAsync(): Promise<void>;
};
/** Seals and opens values. `about` must be the same both times. */
export type ChatSeal = {
  seal(value: Uint8Array, about: Uint8Array): Promise<Uint8Array>;
  open(sealed: Uint8Array, about: Uint8Array): Promise<Uint8Array>;
};
export type ChatStorageDriver = {
  readKey(name: string): Promise<string | null>;
  writeKey(name: string, value: string): Promise<void>;
  deleteKey(name: string): Promise<void>;
  open(file: string): Promise<ChatDatabase>;
  exists(file: string): Promise<boolean>;
  remove(file: string): Promise<void>;
  random(length: number): Uint8Array;
  sealing(key: string): Promise<ChatSeal>;
};

let driver: Promise<ChatStorageDriver> | undefined;
const native = () =>
  (driver ??= (async () => {
    const [secure, sqlite, fs, crypto] = await Promise.all([
      import("expo-secure-store"),
      import("expo-sqlite"),
      import("expo-file-system"),
      import("expo-crypto"),
    ]);
    // Never in iCloud and never on another phone. Don't add a shared access
    // group or a class without ThisDeviceOnly.
    const options = (name: string) => ({
      keychainAccessible: secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      keychainService: name,
    });
    return {
      readKey: (name) => secure.getItemAsync(name, options(name)),
      writeKey: (name, value) => secure.setItemAsync(name, value, options(name)),
      deleteKey: (name) => secure.deleteItemAsync(name, options(name)),
      open: (file) => sqlite.openDatabaseAsync(file, { useNewConnection: true }),
      async exists(file) {
        const folder = String(sqlite.defaultDatabaseDirectory);
        return new fs.File(folder.startsWith("file:") ? folder : "file://" + folder, file).exists;
      },
      remove: (file) => sqlite.deleteDatabaseAsync(file),
      random: (length) => crypto.getRandomBytes(length),
      async sealing(secret) {
        const key = await crypto.AESEncryptionKey.import(secret, "hex");
        return {
          // Each value gets a new random nonce, stored in front of it.
          seal: async (value, about) =>
            (await crypto.aesEncryptAsync(value, key, { additionalData: about })).combined(),
          open: (sealed, about) =>
            crypto.aesDecryptAsync(crypto.AESSealedData.fromCombined(sealed), key, {
              output: "bytes",
              additionalData: about,
            }),
        };
      },
    };
  })());

const nameOf = (accountId: string) => "tngo-chat-" + bytesToHex(sha256(utf8ToBytes(accountId)));
const fileOf = (accountId: string) => nameOf(accountId) + ".db";

const queues = new Map<string, Promise<unknown>>();
const epochs = new Map<string, number>();
const activeHandles = new Map<string, Set<() => Promise<void>>>();

function epochOf(name: string) {
  return epochs.get(name) ?? 0;
}

/** One thing at a time for each account, so open, close, write, and erase never race. */
function inLine<T>(name: string, action: () => Promise<T>): Promise<T> {
  const result = (queues.get(name) ?? Promise.resolve()).then(action, action);
  queues.set(
    name,
    result.catch(() => {}),
  );
  return result;
}
const guarded = async <T>(action: () => Promise<T>) => {
  try {
    return await action();
  } catch (error) {
    if (error instanceof ChatError) throw error;
    throw new ChatError("CHAT_STORAGE_UNAVAILABLE");
  }
};

/** A plain loop: the keys are large and this is quick on a phone. */
function same(a: Uint8Array | null | undefined, b: Uint8Array | null) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let n = 0; n < a.length; n++) if (a[n] !== b[n]) return false;
  return true;
}

/** Whether chat was set up on this phone, without setting it up. */
export async function hasAppChat(accountId: string, supplied?: ChatStorageDriver) {
  return (await (supplied ?? native())).exists(fileOf(accountId));
}

export function openAppChat(
  accountId: string,
  supplied?: ChatStorageDriver,
): Promise<ChatStore & { close: () => void }> {
  const name = nameOf(accountId);
  const startEpoch = epochOf(name);
  const ensureCurrent = () => {
    if (epochOf(name) !== startEpoch) throw new ChatError("CHAT_CLOSED");
  };
  return guarded(async () => {
    const phone = await (supplied ?? native());
    ensureCurrent();
    const { db, box } = await inLine(name, async () => {
      ensureCurrent();
      const known = await phone.exists(fileOf(accountId));
      ensureCurrent();
      let saved: string | null;
      try {
        saved = await phone.readKey(name);
      } catch {
        throw new ChatError("CHAT_STORAGE_UNAVAILABLE");
      }
      ensureCurrent();
      // The files came back without their key, as after moving to a new phone.
      if (known && !saved) throw new ChatError("CHAT_STORAGE_INVALID");
      const secret = saved ?? bytesToHex(phone.random(32));
      if (!saved) {
        ensureCurrent();
        await phone.writeKey(name, secret);
      }
      ensureCurrent();
      const opened = await phone.open(fileOf(accountId));
      try {
        ensureCurrent();
        // A step counts once it is really on disk, and what is erased is wiped.
        await opened.execAsync(
          "PRAGMA journal_mode = DELETE; PRAGMA synchronous = EXTRA; PRAGMA secure_delete = ON;" +
            "CREATE TABLE IF NOT EXISTS chat (name TEXT PRIMARY KEY NOT NULL, value BLOB NOT NULL) WITHOUT ROWID;",
        );
        ensureCurrent();
        return { db: opened, box: await phone.sealing(secret) };
      } catch (error) {
        await opened.closeAsync().catch(() => {});
        throw error;
      }
    });
    // A value sealed for one account and name can't be passed off as another.
    const about = (item: string) => utf8ToBytes(accountId + "\0" + item);
    // What is stored, opened. Chat looks for news every few seconds, and the
    // keys are large, so they aren't opened again each time.
    const opened = new Map<string, Uint8Array | null>();
    let closed = false;
    const check = () => {
      if (closed || epochOf(name) !== startEpoch) throw new ChatError("CHAT_CLOSED");
    };
    const closeNow = async () => {
      if (closed) return;
      closed = true;
      opened.clear();
      await db.closeAsync().catch(() => {});
    };
    let handles = activeHandles.get(name);
    if (!handles) {
      handles = new Set();
      activeHandles.set(name, handles);
    }
    handles.add(closeNow);
    return {
      close() {
        if (closed) return;
        closed = true;
        opened.clear();
        handles?.delete(closeNow);
        // After whatever is still being stored.
        void inLine(name, () => db.closeAsync()).catch(() => {});
      },
      exclusive: (action) => inLine(name, action),
      read: (item) =>
        guarded(async () => {
          check();
          const held = opened.get(item);
          if (held !== undefined) return held;
          const row = await db.getFirstAsync<Row>("SELECT value FROM chat WHERE name = ?", [item]);
          let value: Uint8Array | null = null;
          if (row)
            try {
              value = await box.open(new Uint8Array(row.value), about(item));
            } catch {
              throw new ChatError("CHAT_STORAGE_INVALID");
            }
          if (!closed && epochOf(name) === startEpoch) opened.set(item, value);
          return value;
        }),
      commit: (changes) =>
        guarded(async () => {
          check();
          const news = [...changes].filter(([item, value]) => !same(opened.get(item), value));
          if (!news.length) return;
          const sealed: [string, Uint8Array | null][] = [];
          for (const [item, value] of news)
            sealed.push([item, value && (await box.seal(value, about(item)))]);
          check();
          await db.withTransactionAsync(async () => {
            for (const [item, value] of sealed)
              if (value)
                await db.runAsync("INSERT OR REPLACE INTO chat (name, value) VALUES (?, ?)", [
                  item,
                  value,
                ]);
              else await db.runAsync("DELETE FROM chat WHERE name = ?", [item]);
          });
          // Only what is really stored now. After a failure the old values stand.
          if (!closed && epochOf(name) === startEpoch) {
            for (const [item, value] of news) opened.set(item, value);
          }
        }),
    };
  });
}

/** Erases this account's keys and messages from this phone, cancelling any in-flight open first. */
export async function eraseAppChat(accountId: string, supplied?: ChatStorageDriver) {
  const name = nameOf(accountId);
  // Advance epoch immediately so any suspended openAppChat aborts before creating files or keys.
  epochs.set(name, epochOf(name) + 1);
  const phone = await (supplied ?? native());
  await inLine(name, async () => {
    const handles = activeHandles.get(name);
    if (handles) {
      for (const closeHandle of [...handles]) {
        handles.delete(closeHandle);
        await closeHandle();
      }
    }
    // Without its key the rest can't be read, even if removing it fails.
    await phone.deleteKey(name);
    if (await phone.exists(fileOf(accountId))) await phone.remove(fileOf(accountId));
  });
}
