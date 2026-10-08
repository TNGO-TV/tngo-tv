import { createCrmExporter } from '../crm-service/index.js';
import { validateEnquiryEvent, validateEnquirySnapshot, validateReconciliationRequest } from './client.js';
import { parseRoutingConfiguration } from '../routing.js';
import { BridgeError, fail, guarded } from './errors.js';

/** Trusted fixed-origin app client and the existing single-writer CRM journal. */
export function createEnquiryBridge({ client, crmStore, odooClient, routing: inputRouting } = {}) {
  const routing = parseRoutingConfiguration(inputRouting);
  if (!routing) fail('ROUTING_UNAVAILABLE');
  if (typeof client?.nextEnquiries !== 'function' || typeof client?.readEnquiry !== 'function' || typeof client?.ackEnquiry !== 'function'
      || typeof crmStore?.withLock !== 'function' || typeof odooClient?.verifyRouting !== 'function' || typeof odooClient?.findByReference !== 'function' || typeof odooClient?.createLead !== 'function') fail('CONFIGURATION_ERROR');
  async function run() {
    return guarded('BRIDGE_FAILED', async () => {
      await odooClient.verifyRouting();
      const pending = await client.nextEnquiries();
      if (!Array.isArray(pending) || pending.length > 10) fail('INVALID_RESPONSE');
      const events = pending.map(validateEnquiryEvent);
      if (new Set(events.map(event => event.id)).size !== events.length || new Set(events.map(event => event.enquiryId)).size !== events.length) fail('INVALID_RESPONSE');
      let created = 0, reconciled = 0, acknowledged = 0, held = 0;
      for (const event of events) {
        let sourceSha256, definiteReadRejection = false;
        const source = { async get(id) {
          if (id !== event.enquiryId) fail('SOURCE_UNAVAILABLE');
          let read;
          try { read = await client.readEnquiry(event); }
          catch (error) {
            // Only an authoritative, definite rejection before any Odoo call is
            // safe to hold while advancing to another item in this bounded pass.
            definiteReadRejection = error instanceof BridgeError && ['SOURCE_UNAVAILABLE', 'EVENT_UNAVAILABLE'].includes(error.code);
            throw error;
          }
          if (read?.event?.id !== event.id || read?.event?.enquiryId !== id || read?.event?.version !== event.version) fail('SOURCE_UNAVAILABLE');
          validateEnquirySnapshot({ enquiry: read.enquiry, sourceSha256: read.sourceSha256 }, event, routing);
          sourceSha256 = read.sourceSha256;
          return read.enquiry;
        } };
        // The exporter locks the durable journal before it invokes source.get.
        const exporter = createCrmExporter({ source, store: crmStore, client: odooClient, routing });
        let receipt;
        try { receipt = await exporter.exportEnquiry(event.enquiryId); }
        catch (error) { if (definiteReadRejection) { held++; continue; } throw error; }
        if (!['created', 'reconciled'].includes(receipt?.status) || !Number.isSafeInteger(receipt.leadId) || receipt.leadId < 1 || !/^[a-f0-9]{64}$/.test(sourceSha256)) fail('INVALID_RESPONSE');
        const ack = await client.ackEnquiry(event, { sourceSha256, leadId: receipt.leadId });
        if (ack?.acknowledged !== true || typeof ack.replayed !== 'boolean') fail('ACK_FAILED');
        if (receipt.status === 'created') created++; else reconciled++;
        acknowledged++;
      }
      return { ok: true, code: 'ENQUIRIES_PROCESSED', acknowledged, created, reconciled, held };
    });
  }
  async function reconcile() {
    if (typeof client.nextReconciliations !== 'function' || typeof client.readReconciliation !== 'function'
        || typeof client.ackReconciliation !== 'function') fail('CONFIGURATION_ERROR');
    return guarded('BRIDGE_FAILED', async () => {
      await odooClient.verifyRouting();
      const pending = await client.nextReconciliations();
      if (!Array.isArray(pending) || pending.length > 10) fail('INVALID_RESPONSE');
      const requests = pending.map(validateReconciliationRequest);
      if (new Set(requests.map(value => value.requestId)).size !== requests.length
          || new Set(requests.map(value => value.event.enquiryId)).size !== requests.length) fail('INVALID_RESPONSE');
      let acknowledged = 0, existingLeads = 0, notCreated = 0, held = 0;
      for (const request of requests) {
        let snapshot, definiteReadRejection = false;
        const source = {
          async get() { fail('SOURCE_UNAVAILABLE'); },
          async getReconciliation(id, requestId) {
            if (id !== request.event.enquiryId || requestId !== request.requestId) fail('SOURCE_UNAVAILABLE');
            let read;
            try { read = await client.readReconciliation(request); }
            catch (error) {
              definiteReadRejection = error instanceof BridgeError && ['SOURCE_UNAVAILABLE', 'EVENT_UNAVAILABLE', 'RECONCILIATION_UNAVAILABLE'].includes(error.code);
              throw error;
            }
            const actual = validateReconciliationRequest({ requestId: read?.requestId, previousEvent: read?.previousEvent, event: read?.event });
            if (JSON.stringify(actual) !== JSON.stringify(request)) fail('SOURCE_UNAVAILABLE');
            validateEnquirySnapshot(read.previous, request.previousEvent, routing);
            validateEnquirySnapshot(read.current, request.event, routing);
            snapshot = read;
            return read;
          },
        };
        const exporter = createCrmExporter({ source, store: crmStore, client: odooClient, routing });
        let receipt;
        try { receipt = await exporter.reconcileEnquiry(request.event.enquiryId, request.requestId); }
        catch (error) { if (definiteReadRejection) { held++; continue; } throw error; }
        if (!snapshot || receipt?.requestId !== request.requestId || receipt?.sourceSha256 !== snapshot.current.sourceSha256
            || receipt?.previousSourceSha256 !== snapshot.previous.sourceSha256
            || !['existing_lead', 'not_created'].includes(receipt?.outcome)
            || !['previousFingerprint', 'currentFingerprint'].every(key => typeof receipt[key] === 'string' && /^[a-f0-9]{64}$/.test(receipt[key]))
            || (receipt.outcome === 'existing_lead' ? !Number.isSafeInteger(receipt.leadId) || receipt.leadId < 1 : receipt.leadId !== null)) fail('INVALID_RESPONSE');
        const ack = await client.ackReconciliation(request, {
          sourceSha256: receipt.sourceSha256, previousSourceSha256: receipt.previousSourceSha256,
          previousFingerprint: receipt.previousFingerprint, currentFingerprint: receipt.currentFingerprint,
          outcome: receipt.outcome, leadId: receipt.leadId,
        });
        if (ack?.acknowledged !== true || typeof ack.replayed !== 'boolean' || ack.outcome !== receipt.outcome) fail('ACK_FAILED');
        acknowledged++;
        if (receipt.outcome === 'existing_lead') existingLeads++; else notCreated++;
      }
      return { ok: true, code: 'RECONCILIATIONS_PROCESSED', acknowledged, existingLeads, notCreated, held };
    });
  }
  return Object.freeze({ run, reconcile });
}
