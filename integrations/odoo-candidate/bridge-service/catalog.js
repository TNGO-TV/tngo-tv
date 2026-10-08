import { createCatalogService } from '../catalog-service/index.js';
import { assertBridgeOrigin, MAX_CATALOG_BYTES } from './client.js';
import { fail, guarded } from './errors.js';
import { validateOdooCatalogEnvelope, validateOdooCatalogState } from './catalog-schema.js';

/** Capture the atomic store once, then use its existing validators without another disk read. */
export async function canonicalCatalogState(raw) {
  if (!raw) fail('SNAPSHOT_UNAVAILABLE');
  return guarded('INVALID_SNAPSHOT', async () => {
    const fixed = structuredClone(raw);
    const service = createCatalogService({ store: { read: async () => fixed, transaction: async () => fail('INVALID_ARGUMENT') } });
    const [catalog, mappings, status] = await Promise.all([service.getSnapshot(), service.getMappings(), service.status()]);
    return validateOdooCatalogState({ schemaVersion: 1, companyId: 1, websiteId: 1, catalog,
      mappings: mappings.map(({ programmeId, odooCourseId, companyId, websiteId }) => ({ programmeId, odooCourseId, companyId, websiteId })), lastSync: status.lastSync });
  });
}

export function createCatalogPusher({ origin, sourceStore, journalStore, client } = {}) {
  assertBridgeOrigin(origin);
  if (typeof sourceStore?.read !== 'function' || typeof journalStore?.transaction !== 'function' || typeof client?.pushCatalog !== 'function') fail('CONFIGURATION_ERROR');
  async function push() {
    return guarded('STORE_FAILED', () => journalStore.transaction(async tx => {
      // Preserve safe bridge errors across the catalogue file-store's wrapper.
      try {
        const saved = await tx.read();
        const journal = saved ?? { schemaVersion: 1, origin, nextSequence: 1, pending: null };
        if (!journal || journal.schemaVersion !== 1 || journal.origin !== origin || !Number.isSafeInteger(journal.nextSequence) || journal.nextSequence < 1
            || Object.keys(journal).some(key => !['schemaVersion', 'origin', 'nextSequence', 'pending'].includes(key))) fail('INVALID_STORED_STATE');
        if (journal.nextSequence === Number.MAX_SAFE_INTEGER) fail('SEQUENCE_EXHAUSTED');
        let envelope = journal.pending;
        if (envelope !== null) {
          if (!envelope || envelope.schemaVersion !== 1 || envelope.sequence !== journal.nextSequence
              || Object.keys(envelope).some(key => !['schemaVersion', 'sequence', 'state'].includes(key))) fail('INVALID_STORED_STATE');
          // Validate without rewriting a possibly already received envelope.
          // Retry must preserve the exact journaled payload and sequence.
          try { validateOdooCatalogEnvelope(envelope); }
          catch { fail('INVALID_STORED_STATE'); }
        } else {
          envelope = { schemaVersion: 1, sequence: journal.nextSequence, state: await canonicalCatalogState(await sourceStore.read()) };
          if (Buffer.byteLength(JSON.stringify(envelope), 'utf8') > MAX_CATALOG_BYTES) fail('PAYLOAD_TOO_LARGE');
          await tx.write({ ...journal, pending: envelope });
        }
        const receipt = await client.pushCatalog(envelope);
        if (!receipt || receipt.ok !== true || !['STORED', 'REPLAYED'].includes(receipt.code) || receipt.sequence !== envelope.sequence) fail('INVALID_RESPONSE');
        await tx.write({ ...journal, nextSequence: journal.nextSequence + 1, pending: null });
        return { value: { ok: true, code: receipt.code, sequence: receipt.sequence, courseCount: envelope.state.catalog?.courses.length ?? 0, mappingCount: envelope.state.mappings.length } };
      } catch (error) { return { error }; }
    })).then(result => { if (Object.hasOwn(result, 'error')) return guarded('BRIDGE_FAILED', () => { throw result.error; }); return result.value; });
  }
  return Object.freeze({ push });
}
