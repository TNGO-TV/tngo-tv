/** Where the phone keeps this account's chat keys and messages.
 *
 * Every value is sealed with a key that lives in the phone's own key storage
 * (iOS Keychain, Android Keystore) and never leaves this phone, so a backup of
 * the files can't be opened anywhere else. The values sit in a database that
 * stores each step completely or not at all, also when the phone switches off. */
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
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
export type ChatStorageDriver = {
  readKey(name: string): Promise<string | null>;
  writeKey(name: string, value: string): Promise<void>;
  deleteKey(name: string): Promise<void>;
  open(file: string): Promise<ChatDatabase>;
  exists(file: string): Promise<boolean>;
  remove(file: string): Promise<void>;
  random(length: number): Uint8Array;
};

const NONCE = 24;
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
    };
  })());

const nameOf = (accountId: string) => "tngo-chat-" + bytesToHex(sha256(utf8ToBytes(accountId)));
const fileOf = (accountId: string) => nameOf(accountId) + ".db";

const queues = new Map<string, Promise<unknown>>();
/** One thing at a time for each account, so a key is never used twice. */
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

/** Whether chat was set up on this phone, without setting it up. */
export async function hasAppChat(accountId: string, supplied?: ChatStorageDriver) {
  return (await (supplied ?? native())).exists(fileOf(accountId));
}

export function openAppChat(
  accountId: string,
  supplied?: ChatStorageDriver,
): Promise<ChatStore & { close: () => void }> {
  const name = nameOf(accountId);
  return guarded(async () => {
    const phone = await (supplied ?? native());
    const { db, key } = await inLine(name + ":open", async () => {
      const known = await phone.exists(fileOf(accountId));
      const saved = await phone.readKey(name);
      // The files came back without their key, as after moving to a new phone.
      if (known && !saved) throw new ChatError("CHAT_STORAGE_INVALID");
      const secret = saved ?? bytesToHex(phone.random(32));
      if (!saved) await phone.writeKey(name, secret);
      const opened = await phone.open(fileOf(accountId));
      // A step counts once it is really on disk, and what is erased is wiped.
      await opened.execAsync(
        "PRAGMA journal_mode = DELETE; PRAGMA synchronous = EXTRA; PRAGMA secure_delete = ON;" +
          "CREATE TABLE IF NOT EXISTS chat (name TEXT PRIMARY KEY NOT NULL, value BLOB NOT NULL) WITHOUT ROWID;",
      );
      return { db: opened, key: hexToBytes(secret) };
    });
    // A value sealed for one account and name can't be passed off as another.
    const about = (item: string) => utf8ToBytes(accountId + "\0" + item);
    let closed = false;
    const check = () => {
      if (closed) throw new ChatError("CHAT_CLOSED");
    };
    return {
      close() {
        if (closed) return;
        closed = true;
        // After whatever is still being stored.
        void inLine(name, () => db.closeAsync()).catch(() => {});
      },
      exclusive: (action) => inLine(name, action),
      read: (item) =>
        guarded(async () => {
          check();
          const row = await db.getFirstAsync<Row>("SELECT value FROM chat WHERE name = ?", [item]);
          if (!row) return null;
          const sealed = new Uint8Array(row.value);
          try {
            return xchacha20poly1305(key, sealed.subarray(0, NONCE), about(item)).decrypt(
              sealed.subarray(NONCE),
            );
          } catch {
            throw new ChatError("CHAT_STORAGE_INVALID");
          }
        }),
      commit: (changes) =>
        guarded(async () => {
          check();
          const sealed = [...changes].map(([item, value]): [string, Uint8Array | null] => {
            if (!value) return [item, null];
            const nonce = phone.random(NONCE);
            const data = xchacha20poly1305(key, nonce, about(item)).encrypt(value);
            const out = new Uint8Array(NONCE + data.length);
            out.set(nonce);
            out.set(data, NONCE);
            return [item, out];
          });
          await db.withTransactionAsync(async () => {
            for (const [item, value] of sealed)
              if (value)
                await db.runAsync("INSERT OR REPLACE INTO chat (name, value) VALUES (?, ?)", [
                  item,
                  value,
                ]);
              else await db.runAsync("DELETE FROM chat WHERE name = ?", [item]);
          });
        }),
    };
  });
}

/** Erases this account's keys and messages from this phone. */
export async function eraseAppChat(accountId: string, supplied?: ChatStorageDriver) {
  const name = nameOf(accountId);
  const phone = await (supplied ?? native());
  await inLine(name, async () => {
    // Without its key the rest can't be read, even if removing it fails.
    await phone.deleteKey(name);
    if (await phone.exists(fileOf(accountId))) await phone.remove(fileOf(accountId));
  });
}
