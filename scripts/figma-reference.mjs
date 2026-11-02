import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { frameViewport } from './figma-check-core.mjs';

/** Connected-tool exports retain provenance and both geometry and raster hashes.
 * These are captured references, not a substitute for owner approval in PAGE-MAP.
 */
export async function loadExportedReference(directory, frame) {
  const name = `${frame.file}-${frame.node.replace(':', '-')}`;
  const metadata = JSON.parse(await readFile(path.join(directory, `${name}.json`), 'utf8'));
  if (metadata.file !== frame.file || metadata.document?.id !== frame.node
    || metadata.provenance !== 'connected-figma-export'
    || typeof metadata.sessionId !== 'string' || !metadata.sessionId
    || !Number.isFinite(Date.parse(metadata.exportedAt))) throw new Error('Invalid exported Figma reference provenance');
  frameViewport(metadata.document.absoluteBoundingBox, frame.width);
  const documentHash = createHash('sha256').update(JSON.stringify(metadata.document)).digest('hex');
  if (documentHash !== metadata.geometrySha256) throw new Error('Exported Figma geometry hash mismatch');
  const ids = new Set();
  function validate(node) {
    if (!/^I?\d+:\d+(;\d+:\d+)*$/.test(node.id) || ids.has(node.id)) throw new Error('Invalid exported Figma node identity');
    ids.add(node.id);
    if (node.absoluteBoundingBox) {
      const box = node.absoluteBoundingBox;
      if (['x', 'y', 'width', 'height'].some(key => !Number.isFinite(box[key])) || box.width < 0 || box.height < 0) throw new Error('Invalid exported Figma geometry');
    }
    if (node.children !== undefined && !Array.isArray(node.children)) throw new Error('Invalid exported Figma children');
    for (const child of node.children ?? []) validate(child);
  }
  validate(metadata.document);
  const png = await readFile(path.join(directory, `${name}.png`));
  if (createHash('sha256').update(png).digest('hex') !== metadata.pngSha256) throw new Error('Exported Figma PNG hash mismatch');
  return { document: metadata.document, png, version: null,
    reference: { mode: 'connected-tool-export', sessionId: metadata.sessionId, exportedAt: metadata.exportedAt, geometrySha256: documentHash, pngSha256: metadata.pngSha256 } };
}
