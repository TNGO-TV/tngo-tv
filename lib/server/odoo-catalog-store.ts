import { ODOO_CATALOG_MAX_BYTES, OdooCatalogError, validateOdooCatalogEnvelope, type OdooCatalogEnvelope } from './odoo-catalog-schema.js';

// Not represented in media_assets or any public asset route.
export const ODOO_CATALOG_STORAGE_KEY = 'integrations/odoo/catalog-state.json';

export async function readOdooCatalogSnapshot(bucket: R2Bucket) {
  try {
    const object = await bucket.get(ODOO_CATALOG_STORAGE_KEY);
    if (!object) return null;
    if (object.size > ODOO_CATALOG_MAX_BYTES || object.size < 1) throw new OdooCatalogError('INVALID_STORED_SNAPSHOT');
    let envelope: OdooCatalogEnvelope;
    try { envelope = validateOdooCatalogEnvelope(await object.json()); }
    catch { throw new OdooCatalogError('INVALID_STORED_SNAPSHOT'); }
    return { envelope, etag: object.etag, receivedAt: object.uploaded.toISOString() };
  } catch (error) {
    if (error instanceof OdooCatalogError) throw error;
    throw new OdooCatalogError('STORAGE_UNAVAILABLE');
  }
}

export async function storeOdooCatalogSnapshot(bucket: R2Bucket, input: unknown) {
  const incoming = validateOdooCatalogEnvelope(input);
  const encoded = JSON.stringify(incoming);
  if (new TextEncoder().encode(encoded).byteLength > ODOO_CATALOG_MAX_BYTES) throw new OdooCatalogError('PAYLOAD_TOO_LARGE');
  const current = await readOdooCatalogSnapshot(bucket);
  if (current) {
    const previous = current.envelope;
    if (incoming.sequence < previous.sequence) return { ok: false as const, code: 'STALE_SEQUENCE', currentSequence: previous.sequence };
    if (incoming.sequence === previous.sequence) {
      return JSON.stringify(previous) === encoded
        ? { ok: true as const, code: 'REPLAYED', sequence: incoming.sequence }
        : { ok: false as const, code: 'SEQUENCE_CONFLICT', currentSequence: previous.sequence };
    }
    if ((previous.state.catalog && (!incoming.state.catalog || incoming.state.catalog.updatedAt < previous.state.catalog.updatedAt)) ||
        (previous.state.lastSync && (!incoming.state.lastSync || incoming.state.lastSync.at < previous.state.lastSync.at))) {
      return { ok: false as const, code: 'STALE_SNAPSHOT', currentSequence: previous.sequence };
    }
  }
  try {
    const stored = await bucket.put(ODOO_CATALOG_STORAGE_KEY, encoded, {
      onlyIf: current ? { etagMatches: current.etag } : new Headers({ 'if-none-match': '*' }),
      httpMetadata: { contentType: 'application/json', cacheControl: 'private, no-store' },
    });
    if (!stored) return { ok: false as const, code: 'WRITE_CONFLICT' };
    return { ok: true as const, code: 'STORED', sequence: incoming.sequence };
  } catch { throw new OdooCatalogError('STORAGE_UNAVAILABLE'); }
}
