import yauzl from 'yauzl-promise';
import { mkdir } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Transform } from 'node:stream';
import { join, dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';

/** Extract GitHub source archives into a newly created, private staging tree.
 * No links, duplicate entries, escaping paths or unbounded decompression.
 */
export async function extractH5pSource(bytes, directory) {
  const zip = await yauzl.fromBuffer(bytes, { validateEntrySizes: true, validateFilenames: true, strictFilenames: true });
  const seen = new Set();let prefix, total = 0, count = 0;
  try {
    await mkdir(directory, { recursive: false });
    for await (const entry of zip) {
      const parts = entry.filename.split('/'), archiveRoot = parts.shift();
      if (!archiveRoot || !/^[A-Za-z0-9_.-]+$/.test(archiveRoot) || (prefix && archiveRoot !== prefix)) throw new Error('Invalid H5P source archive root');
      prefix = archiveRoot;
      const isDirectory = entry.filename.endsWith('/');if (isDirectory) parts.pop();
      const relative = parts.join('/'), type = (entry.externalFileAttributes >>> 16) & 0xf000;
      if (parts.some(part => !part || part === '.' || part === '..' || /[\\%\x00-\x1f\x7f]/.test(part))
        || ![0, 0x4000, 0x8000].includes(type) || (relative && seen.has(relative))
        || ++count > 10000 || entry.uncompressedSize > 16 * 1024 * 1024) throw new Error('Unsafe H5P source archive');
      if (!relative) continue;
      seen.add(relative);const target = join(directory, relative);
      if (isDirectory) { await mkdir(target, { recursive: true });continue; }
      await mkdir(dirname(target), { recursive: true });
      let fileBytes = 0;
      const bounded = new Transform({ transform(chunk, _encoding, callback) {
        fileBytes += chunk.length;total += chunk.length;
        callback(fileBytes > 16 * 1024 * 1024 || total > 128 * 1024 * 1024 ? new Error('Unsafe H5P source archive size') : null, chunk);
      } });
      await pipeline(await entry.openReadStream(), bounded, createWriteStream(target, { flags: 'wx' }));
    }
  } catch (error) {
    throw new Error(`Unsafe H5P source archive: ${error.message}`, { cause: error });
  } finally { await zip.close(); }
  return { files: seen.size, bytes: total };
}
