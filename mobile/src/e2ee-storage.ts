import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  createDevice,
  decryptLocal,
  encryptLocal,
  e2eeId,
  type DeviceSecrets,
  type Entropy,
  type AccountE2eeState,
} from "./e2ee-crypto.ts";

/** SecureStore protects exportable software keys at rest. No Secure Enclave
 * X25519, Android hardware security level, reliable JS zeroization, or browser
 * hardware backing is asserted. Ciphertext history may be OS-backed-up; the
 * ThisDeviceOnly key is not migratable. Reinstall requires explicit review. */
export interface E2eeStorageDriver {
  readSecret(key: string): Promise<string | null>;
  writeSecret(key: string, value: string): Promise<void>;
  deleteSecret(key: string): Promise<void>;
  readFile(account: string, name: string): Promise<string | null>;
  writeFile(account: string, name: string, value: string): Promise<void>;
  removeFiles(account: string): Promise<void>;
  entropy: Entropy;
}
type Keys = { version: 1; localKey: string; device: DeviceSecrets; installation: string };
export type { AccountE2eeState, LocalHistoryItem } from "./e2ee-crypto.ts";
const empty = (): AccountE2eeState => ({
  version: 1,
  history: [],
  pins: {},
  encryptedConversations: [],
  protocolState: {},
});
const accountKey = (accountId: string) =>
  "tngo.e2ee.v1." + bytesToHex(sha256(new TextEncoder().encode(e2eeId(accountId))));
const queues = new Map<string, Promise<unknown>>();
const generations = new Map<string, number>();
function serial<T>(scope: string, action: () => Promise<T>): Promise<T> {
  const pending = (queues.get(scope) ?? Promise.resolve()).catch(() => {}).then(action);
  queues.set(scope, pending);
  void pending
    .finally(() => {
      if (queues.get(scope) === pending) queues.delete(scope);
    })
    .catch(() => {});
  return pending;
}
let nativeDriver: Promise<E2eeStorageDriver> | undefined;
async function native(): Promise<E2eeStorageDriver> {
  return (nativeDriver ??= (async () => {
    const [secure, fs, crypto, rn] = await Promise.all([
      import("expo-secure-store"),
      import("expo-file-system"),
      import("expo-crypto"),
      import("react-native"),
    ]);
    if (rn.Platform.OS !== "ios" && rn.Platform.OS !== "android")
      throw new Error("E2EE_NATIVE_STORAGE_REQUIRED");
    // Expo's iOS implementation does not set kSecAttrSynchronizable. Do not add
    // a shared accessGroup or replace ThisDeviceOnly with a migratable class.
    const options = {
      keychainAccessible: secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      keychainService: "tv.tngo.e2ee.v1",
    };
    const directory = (scope: string) => new fs.Directory(fs.Paths.document, scope);
    return {
      entropy: (length) => crypto.getRandomBytes(length),
      readSecret: (key) => secure.getItemAsync(key, { ...options, keychainService: key }),
      writeSecret: (key, value) =>
        secure.setItemAsync(key, value, { ...options, keychainService: key }),
      deleteSecret: (key) => secure.deleteItemAsync(key, { ...options, keychainService: key }),
      async readFile(scope, name) {
        const file = new fs.File(directory(scope), name);
        return file.exists ? await file.text() : null;
      },
      async writeFile(scope, name, value) {
        const dir = directory(scope);
        dir.create({ intermediates: true, idempotent: true });
        // The file contains AEAD ciphertext only. Failed/torn writes fail closed
        // on the next read; no durability/atomic-write guarantee is asserted.
        const file = new fs.File(dir, name);
        file.write(value);
      },
      async removeFiles(scope) {
        const dir = directory(scope);
        if (dir.exists) dir.delete();
      },
    };
  })());
}
export async function openAccountE2eeData(accountId: string, supplied?: E2eeStorageDriver) {
  const driver = supplied ?? (await native()),
    scope = accountKey(accountId),
    generation = generations.get(scope) ?? 0;
  const ensureActive = () => {
    if ((generations.get(scope) ?? 0) !== generation) throw new Error("E2EE_ACCOUNT_CLEARED");
  };
  async function keys() {
    ensureActive();
    const raw = await driver.readSecret(scope);
    if (!raw) throw new Error("E2EE_KEYS_UNAVAILABLE");
    const value = JSON.parse(raw) as Keys;
    if (value.version !== 1 || value.device.bundle.accountId !== accountId)
      throw new Error("E2EE_STORAGE_INVALID");
    return value;
  }
  await serial(scope, async () => {
    ensureActive();
    const saved = await driver.readSecret(scope),
      marker = await driver.readFile(scope, "installation");
    if (saved) {
      const parsed = JSON.parse(saved) as Keys;
      if (
        parsed.version !== 1 ||
        parsed.device.bundle.accountId !== accountId ||
        !marker ||
        marker !== parsed.installation
      )
        throw new Error("E2EE_REINSTALL_REVIEW_REQUIRED");
      return;
    }
    if (marker) throw new Error("E2EE_KEYS_LOST_REVIEW_REQUIRED");
    const installation = bytesToHex(driver.entropy(16));
    const value: Keys = {
      version: 1,
      installation,
      localKey: bytesToHex(driver.entropy(32)),
      device: createDevice(accountId, bytesToHex(driver.entropy(16)), driver.entropy),
    };
    await driver.writeSecret(scope, JSON.stringify(value));
    await driver.writeFile(scope, "installation", installation);
    await driver.writeFile(
      scope,
      "history",
      encryptLocal(value.localKey, accountId, JSON.stringify(empty()), driver.entropy),
    );
  });
  return {
    async device() {
      return await serial(scope, async () => (await keys()).device);
    },
    async read(now = Date.now()): Promise<AccountE2eeState> {
      return await this.update((state) => state, now);
    },
    async update(
      change: (state: AccountE2eeState) => AccountE2eeState,
      now = Date.now(),
    ): Promise<AccountE2eeState> {
      return await serial(scope, async () => {
        const secret = await keys(),
          payload = await driver.readFile(scope, "history");
        if (!payload) throw new Error("E2EE_HISTORY_UNAVAILABLE");
        const current = JSON.parse(
          decryptLocal(secret.localKey, accountId, payload),
        ) as AccountE2eeState;
        if (
          current.version !== 1 ||
          !Array.isArray(current.history) ||
          !Array.isArray(current.encryptedConversations)
        )
          throw new Error("E2EE_STORAGE_INVALID");
        current.history = current.history.filter((m) => m.expiresAt === null || m.expiresAt > now);
        const priorEncrypted = [...current.encryptedConversations];
        const next = change(current);
        if (
          next.version !== 1 ||
          priorEncrypted.some((id) => !next.encryptedConversations.includes(id))
        )
          throw new Error("E2EE_DOWNGRADE_FORBIDDEN");
        if (next.history.length > 1000) throw new Error("E2EE_HISTORY_LIMIT");
        const encoded = JSON.stringify(next);
        if (encoded.length > 1024 * 1024) throw new Error("E2EE_HISTORY_LIMIT");
        ensureActive();
        await driver.writeFile(
          scope,
          "history",
          encryptLocal(secret.localKey, accountId, encoded, driver.entropy),
        );
        ensureActive();
        return structuredClone(next);
      });
    },
  };
}
/** Call with the authenticated account ID before final account deletion. Await
 * completion. This does not revoke server public bundles or other devices. */
export async function clearAccountE2eeData(accountId: string, supplied?: E2eeStorageDriver) {
  const scope = accountKey(accountId),
    driver = supplied ?? (await native());
  generations.set(scope, (generations.get(scope) ?? 0) + 1);
  return await serial(scope, async () => {
    // Delete the decryption key even if filesystem removal subsequently fails.
    await driver.deleteSecret(scope);
    await driver.removeFiles(scope);
  });
}
