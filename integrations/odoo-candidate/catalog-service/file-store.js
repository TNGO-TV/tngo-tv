import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { userInfo } from 'node:os';
import { randomUUID } from 'node:crypto';
import { CatalogServiceError, fail } from './errors.js';

const STATE_FILE = 'catalog-state.json';
const LOCK_FILE = '.writer.lock';
const MAX_FILE_BYTES = 16 * 1024 * 1024;

function currentUid() {
  if (process.platform !== 'linux') fail('LINUX_REQUIRED');
  const uid = process.getuid();
  if (process.geteuid() !== uid) fail('UNSAFE_STORAGE');
  return uid;
}

function privateFile(stat, uid) {
  if (!stat.isFile() || stat.isSymbolicLink() || stat.uid !== uid ||
      (stat.mode & 0o7777) !== 0o600 || stat.nlink !== 1) fail('UNSAFE_STORAGE');
}

async function existingFile(filename, uid) {
  try {
    const stat = await fs.lstat(filename);
    privateFile(stat, uid);
    return stat;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function privateDirectory(directory, uid, create) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory) || path.normalize(directory) !== directory || directory === '/') fail('UNSAFE_STORAGE');
  let current = '/';
  const parts = directory.split('/').filter(Boolean);
  for (const [index, component] of parts.entries()) {
    current = path.join(current, component);
    let stat;
    try { stat = await fs.lstat(current); } catch (error) {
      if (!create || error.code !== 'ENOENT') throw error;
      try { await fs.mkdir(current, { mode: 0o700 }); } catch (mkdirError) {
        if (mkdirError.code !== 'EEXIST') throw mkdirError;
      }
      stat = await fs.lstat(current);
    }
    if (!stat.isDirectory() || stat.isSymbolicLink() || ![0, uid].includes(stat.uid) || (stat.mode & 0o022)) fail('UNSAFE_STORAGE');
    if (index === parts.length - 1 && (stat.uid !== uid || (stat.mode & 0o7777) !== 0o700)) fail('UNSAFE_STORAGE');
  }
}

async function boundedRead(handle, maximum) {
  const chunks = [];
  let size = 0;
  while (size <= maximum) {
    const chunk = Buffer.alloc(Math.min(64 * 1024, maximum + 1 - size));
    const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
    if (!bytesRead) break;
    size += bytesRead;
    if (size > maximum) fail('SNAPSHOT_TOO_LARGE');
    chunks.push(chunk.subarray(0, bytesRead));
  }
  return Buffer.concat(chunks, size);
}

async function readPrivateFile(filename, uid, maximum) {
  await existingFile(filename, uid);
  const handle = await fs.open(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    privateFile(await handle.stat(), uid);
    return await boundedRead(handle, maximum);
  } finally { await handle.close(); }
}

function storageError(error) {
  if (error instanceof CatalogServiceError) throw error;
  fail('STORE_FAILED');
}

export function defaultStorageDirectory() {
  return path.join(userInfo().homedir, '.tngo-odoo', 'catalog');
}

/** Read only the fixed VPS credential; never accepts a credential path or key argument. */
export async function readVpsApiKey() {
  try {
    const uid = currentUid();
    const directory = path.join(userInfo().homedir, '.tngo-odoo');
    await privateDirectory(directory, uid, false);
    const bytes = await readPrivateFile(path.join(directory, 'api-key'), uid, 4097);
    const key = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\n$/, '');
    if (!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key)) fail('CONFIGURATION_ERROR');
    return key;
  } catch (error) { storageError(error); }
}

/** Trusted filesystem adapter. Every mutation must run inside transaction(). */
export function createFileStore(directory = defaultStorageDirectory()) {
  async function prepare() {
    const uid = currentUid();
    await privateDirectory(directory, uid, true);
    return uid;
  }

  async function read() {
    try {
      const uid = await prepare();
      const filename = path.join(directory, STATE_FILE);
      if (!(await existingFile(filename, uid))) return null;
      const raw = await readPrivateFile(filename, uid, MAX_FILE_BYTES);
      try {
        const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
        if (parsed === null) fail('INVALID_STORED_STATE'); // Only an absent file may use the null sentinel.
        return parsed;
      } catch { fail('INVALID_STORED_STATE'); }
    } catch (error) { storageError(error); }
  }

  async function write(state) {
    const uid = await prepare();
    const bytes = Buffer.from(JSON.stringify(state) + '\n');
    if (bytes.length > MAX_FILE_BYTES) fail('SNAPSHOT_TOO_LARGE');
    const temporary = path.join(directory, `.catalog-state.${randomUUID()}.tmp`);
    let handle;
    try {
      handle = await fs.open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      await handle.chmod(0o600);
      privateFile(await handle.stat(), uid);
      await handle.writeFile(bytes);
      await handle.sync();
      await handle.close();
      handle = undefined;
      await existingFile(path.join(directory, STATE_FILE), uid);
      await fs.rename(temporary, path.join(directory, STATE_FILE));
      const dirHandle = await fs.open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      try { await dirHandle.sync(); } finally { await dirHandle.close(); }
    } finally {
      if (handle) await handle.close();
      try { await fs.unlink(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }

  async function transaction(operation) {
    let lock, lockIdentity;
    const lockPath = path.join(directory, LOCK_FILE);
    try {
      const uid = await prepare();
      try { lock = await fs.open(lockPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600); } catch (error) {
        if (error.code === 'EEXIST') { await existingFile(lockPath, uid); fail('WRITER_BUSY'); }
        throw error;
      }
      await lock.chmod(0o600);
      lockIdentity = await lock.stat();
      privateFile(lockIdentity, uid);
      await lock.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }) + '\n');
      await lock.sync();
      return await operation({ read, write });
    } catch (error) { storageError(error); } finally {
      if (lock) {
        await lock.close();
        const current = await fs.lstat(lockPath).catch(() => null);
        if (current && lockIdentity && current.ino === lockIdentity.ino && current.dev === lockIdentity.dev && !current.isSymbolicLink()) await fs.unlink(lockPath);
      }
    }
  }

  return Object.freeze({ read, transaction });
}
