import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { parseRoutingConfiguration } from '../routing.js';
import { fail, guarded } from './errors.js';

/** Read an operator-installed nonsecret receipt without changing files or settings. */
export async function readRoutingConfigurationFile(filename) {
  if (process.platform !== 'linux') fail('LINUX_REQUIRED');
  return guarded('ROUTING_UNAVAILABLE', async () => {
    const uid = process.getuid();
    if (uid !== process.geteuid() || typeof filename !== 'string' || !path.isAbsolute(filename)
        || path.normalize(filename) !== filename) fail('ROUTING_UNAVAILABLE');
    let current = '/';
    for (const part of path.dirname(filename).split('/').filter(Boolean)) {
      current = path.join(current, part);
      const stat = await fs.lstat(current);
      if (!stat.isDirectory() || stat.isSymbolicLink() || ![0, uid].includes(stat.uid) || (stat.mode & 0o022)) fail('ROUTING_UNAVAILABLE');
    }
    const trustedFile = stat => stat.isFile() && !stat.isSymbolicLink() && [0, uid].includes(stat.uid)
      && stat.nlink === 1 && !(stat.mode & 0o022) && stat.size > 0 && stat.size <= 8192;
    if (!trustedFile(await fs.lstat(filename))) fail('ROUTING_UNAVAILABLE');
    const handle = await fs.open(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      if (!trustedFile(await handle.stat())) fail('ROUTING_UNAVAILABLE');
      const bytes = Buffer.alloc(8193);
      let size = 0;
      while (size < bytes.length) {
        const result = await handle.read(bytes, size, bytes.length - size, null);
        if (!result.bytesRead) break;
        size += result.bytesRead;
      }
      if (size > 8192) fail('ROUTING_UNAVAILABLE');
      const routing = parseRoutingConfiguration(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
      if (!routing) fail('ROUTING_UNAVAILABLE');
      return routing;
    } finally { await handle.close(); }
  });
}
