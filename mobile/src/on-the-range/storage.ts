import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { SITE } from "../runtime.ts";
import {
  parseRangeCatalog,
  parseRangeManifest,
  type RangeCatalog,
  type RangeManifest,
} from "../../../lib/domain/on-the-range/pack.ts";
import type { RangeRecord } from "../../../lib/domain/on-the-range/records.ts";
export type SavedPack = { manifest: RangeManifest; catalog: RangeCatalog; savedAt: string };
let database: Promise<SQLiteDatabase> | undefined;
function db() {
  return (database ??= (async () => {
    const d = await openDatabaseAsync("tngo-range-v1.db");
    await d.execAsync(
      "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS range_pack (id INTEGER PRIMARY KEY CHECK(id=1), manifest TEXT NOT NULL, catalog TEXT NOT NULL, saved_at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS range_asset (path TEXT PRIMARY KEY, bytes BLOB NOT NULL); CREATE TABLE IF NOT EXISTS range_journal (scope TEXT PRIMARY KEY, value BLOB NOT NULL);",
    );
    return d;
  })().catch((e) => {
    database = undefined;
    throw e;
  }));
}
async function response(path: string, max: number, signal?: AbortSignal) {
  const url = new URL(path, SITE);
  if (url.origin !== SITE || !url.pathname.startsWith("/range-pack/"))
    throw new Error("Invalid range resource.");
  const r = await fetch(url.href, {
    signal,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  if (!r.ok || Number(r.headers.get("content-length")) > max)
    throw new Error("Range pack download failed.");
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (!bytes.length || bytes.length > max)
    throw new Error("Range pack download exceeded its size limit.");
  return bytes;
}
export async function readSavedPack(): Promise<SavedPack | null> {
  const d = await db();
  const r = await d.getFirstAsync<{ manifest: string; catalog: string; saved_at: string }>(
    "SELECT manifest,catalog,saved_at FROM range_pack WHERE id=1",
  );
  return r
    ? {
        manifest: parseRangeManifest(JSON.parse(r.manifest)),
        catalog: parseRangeCatalog(JSON.parse(r.catalog)),
        savedAt: r.saved_at,
      }
    : null;
}
/** Catalog updates are committed only once every requested asset has passed its byte and hash checks. */
export async function downloadPack(
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<SavedPack> {
  const manifest = parseRangeManifest(
    JSON.parse(
      new TextDecoder().decode(await response("/range-pack/manifest.json", 500_000, signal)),
    ),
  );
  const d = await db();
  const files = new Map<string, Uint8Array>();
  let done = 0;
  onProgress(done, manifest.assets.length);
  for (const asset of manifest.assets) {
    if (signal?.aborted) throw new Error("Download cancelled.");
    const existing = await d.getFirstAsync<{ bytes: Uint8Array }>(
      "SELECT bytes FROM range_asset WHERE path=?",
      [asset.path],
    );
    const bytes =
      existing &&
      existing.bytes.length === asset.bytes &&
      bytesToHex(sha256(existing.bytes)) === asset.sha256
        ? existing.bytes
        : await response(asset.path, asset.bytes, signal);
    if (bytes.length !== asset.bytes || bytesToHex(sha256(bytes)) !== asset.sha256)
      throw new Error("Range pack integrity check failed. Previous pack retained.");
    files.set(asset.path, bytes);
    onProgress(++done, manifest.assets.length);
  }
  const content = new TextDecoder().decode(files.get(manifest.catalog_path));
  const catalog = parseRangeCatalog(JSON.parse(content));
  if (catalog.content_version !== manifest.version) throw new Error("Range pack version mismatch.");
  const savedAt = new Date().toISOString();
  if (signal?.aborted) throw new Error("Download cancelled.");
  await d.withExclusiveTransactionAsync(async (t) => {
    await t.runAsync("DELETE FROM range_asset");
    for (const [path, bytes] of files)
      await t.runAsync("INSERT INTO range_asset(path,bytes) VALUES(?,?)", [path, bytes]);
    await t.runAsync(
      "INSERT OR REPLACE INTO range_pack(id,manifest,catalog,saved_at) VALUES(1,?,?,?)",
      [JSON.stringify(manifest), content, savedAt],
    );
  });
  return { manifest, catalog, savedAt };
}
export async function removePack() {
  const d = await db();
  await d.withExclusiveTransactionAsync(async (t) => {
    await t.runAsync("DELETE FROM range_asset");
    await t.runAsync("DELETE FROM range_pack");
  });
}
export async function materializeAsset(path: string, pack: SavedPack) {
  const asset = pack.manifest.assets.find((a) => a.path === path);
  if (!asset) throw new Error("Asset not in saved pack.");
  const d = await db();
  const result = await d.getFirstAsync<{ bytes: Uint8Array }>(
    "SELECT bytes FROM range_asset WHERE path=?",
    [path],
  );
  if (
    !result ||
    result.bytes.length !== asset.bytes ||
    bytesToHex(sha256(result.bytes)) !== asset.sha256
  )
    throw new Error("Offline asset unavailable. Download the pack again.");
  const file = new File(Paths.cache, path.split("/").at(-1)!);
  file.write(result.bytes);
  return file;
}
export type GearProfile = { id: string; label: string; platform: string };
export type Journal = {
  version: 1;
  records: RangeRecord[];
  gear: GearProfile[];
  plan: string[];
  sun: boolean;
};
export const newJournal = (): Journal => ({
  version: 1,
  records: [],
  gear: [],
  plan: [],
  sun: false,
});
const scopeFor = (account: string) => bytesToHex(sha256(utf8ToBytes("range-journal:" + account)));
const keyFor = (scope: string) => "tngo.range." + scope;
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const queue = new Map<string, Promise<unknown>>();
function serial<T>(account: string, work: () => Promise<T>) {
  const key = scopeFor(account);
  const next = (queue.get(key) ?? Promise.resolve()).then(work, work);
  queue.set(
    key,
    next.catch(() => {}),
  );
  return next;
}
async function readJournalInner(account: string): Promise<Journal> {
  const scope = scopeFor(account),
    d = await db();
  const row = await d.getFirstAsync<{ value: Uint8Array }>(
    "SELECT value FROM range_journal WHERE scope=?",
    [scope],
  );
  if (!row) return newJournal();
  const secret = await SecureStore.getItemAsync(keyFor(scope), options);
  if (!secret) throw new Error("Local journal key unavailable.");
  const key = await Crypto.AESEncryptionKey.import(secret, "hex");
  const plain = await Crypto.aesDecryptAsync(Crypto.AESSealedData.fromCombined(row.value), key, {
    output: "bytes",
    additionalData: utf8ToBytes(scope),
  });
  const journal = JSON.parse(new TextDecoder().decode(plain)) as Journal;
  if (
    journal.version !== 1 ||
    !Array.isArray(journal.records) ||
    !Array.isArray(journal.gear) ||
    !Array.isArray(journal.plan)
  )
    throw new Error("Invalid local journal.");
  return journal;
}
export function readJournal(account: string) {
  return serial(account, () => readJournalInner(account));
}
export function updateJournal(account: string, change: (current: Journal) => Journal) {
  return serial(account, async () => {
    const scope = scopeFor(account);
    const current = await readJournalInner(account);
    const next = change(current);
    const data = utf8ToBytes(JSON.stringify(next));
    if (data.length > 5_000_000) throw new Error("Local journal storage limit reached.");
    let secret = await SecureStore.getItemAsync(keyFor(scope), options);
    if (!secret) {
      secret = bytesToHex(Crypto.getRandomBytes(32));
      await SecureStore.setItemAsync(keyFor(scope), secret, options);
    }
    const key = await Crypto.AESEncryptionKey.import(secret, "hex");
    const sealed = await Crypto.aesEncryptAsync(data, key, { additionalData: utf8ToBytes(scope) });
    const d = await db();
    await d.runAsync("INSERT OR REPLACE INTO range_journal(scope,value) VALUES(?,?)", [
      scope,
      await sealed.combined(),
    ]);
    return next;
  });
}
export function clearRangeJournal(account: string) {
  return serial(account, async () => {
    const scope = scopeFor(account),
      d = await db();
    await d.runAsync("DELETE FROM range_journal WHERE scope=?", [scope]);
    await SecureStore.deleteItemAsync(keyFor(scope), options);
  });
}
