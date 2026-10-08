import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { userInfo } from 'node:os';
import { fail, guarded } from './errors.js';

const FILES = Object.freeze({ catalog: 'catalog-token', enquiries: 'enquiries-token', commerce: 'commerce-token' });
export function defaultTokenDirectory() { return path.join(userInfo().homedir, '.tngo-odoo', 'bridge'); }
function privateFile(stat, uid) {
  if (!stat.isFile() || stat.isSymbolicLink() || stat.uid !== uid || stat.nlink !== 1 || (stat.mode & 0o7777) !== 0o600) fail('UNSAFE_STORAGE');
}
/** Trusted deployment directory only; the credential filenames are fixed. No file creation. */
export async function readBridgeToken(kind, directory) {
  if (!Object.hasOwn(FILES, kind)) fail('INVALID_ARGUMENT');
  if (process.platform !== 'linux') fail('LINUX_REQUIRED');
  return guarded('TOKEN_UNAVAILABLE', async () => {
    directory ??= defaultTokenDirectory();
    const uid = process.getuid();
    if (uid !== process.geteuid() || typeof directory !== 'string' || !path.isAbsolute(directory)
        || path.normalize(directory) !== directory || directory === '/') fail('UNSAFE_STORAGE');
    let current = '/';
    const parts = directory.split('/').filter(Boolean);
    for (const [index, part] of parts.entries()) {
      current = path.join(current, part);
      const stat = await fs.lstat(current);
      if (!stat.isDirectory() || stat.isSymbolicLink() || ![0, uid].includes(stat.uid) || (stat.mode & 0o022)) fail('UNSAFE_STORAGE');
      if (index === parts.length - 1 && (stat.uid !== uid || (stat.mode & 0o7777) !== 0o700)) fail('UNSAFE_STORAGE');
    }
    const filename = path.join(directory, FILES[kind]);
    privateFile(await fs.lstat(filename), uid);
    const handle = await fs.open(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat();
      privateFile(stat, uid);
      if (stat.size < 64 || stat.size > 65) fail('UNSAFE_STORAGE');
      const bytes = Buffer.alloc(66);
      let size = 0;
      while (size < bytes.length) {
        const result = await handle.read(bytes, size, bytes.length - size, null);
        if (!result.bytesRead) break;
        size += result.bytesRead;
      }
      const token = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)).replace(/\n$/, '');
      if (!/^[a-f0-9]{64}$/.test(token)) fail('UNSAFE_STORAGE');
      return token;
    } finally { await handle.close(); }
  });
}
