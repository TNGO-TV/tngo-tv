// Server-only, outward-only export. Inject a committed source and one durable writer.
import { parseRoutingConfiguration, resolveRoutingRoute } from '../routing.js';
import { hash, identity, object, positiveId, snapshot } from './enquiry-snapshot.js';
import { effectiveFingerprint, receiptFor, requestIdentity, validateEntry } from './journal.js';
import { reconciliationRequest } from './reconciliation.js';
import { fail, guarded } from './errors.js';
export { CrmExportError } from './errors.js';

const escape = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function valuesFor(e, reference, fingerprint, pipeline) {
  const provenance = [
    ['TNGo reference', e.publicReference], ['Channel', e.channelId], ['Recipient', e.recipientLabel],
    ['Country', e.country], ['Received', e.createdAt], ['Native status', e.status], ['Native version', e.version],
    ['Consented routing', 'confirmed'], ['Route', e.routing.routeId], ['Routing recorded', e.routing.recordedAt],
  ];
  return {
    name: e.subject, type: 'opportunity', contact_name: e.senderName, email_from: e.replyEmail,
    description: `<p>${escape(e.message).replace(/\r\n?|\n/g, '<br>')}</p><ul>${provenance.map(([label, value]) => `<li>${label}: ${escape(value)}</li>`).join('')}</ul>`,
    company_id: pipeline.companyId, team_id: pipeline.teamId, stage_id: pipeline.stageId, user_id: false,
    x_tngo_enquiry_ref: reference, x_tngo_enquiry_hash: fingerprint,
  };
}

function reconcile(rows, reference, fingerprint, previous, pipeline) {
  if (!Array.isArray(rows)) fail('INVALID_RESPONSE');
  if (rows.length > 1) fail('DUPLICATE_LEAD');
  if (!rows.length) return null;
  const row = rows[0];
  if (!object(row) || !positiveId(row.id) || !Array.isArray(row.company_id) || row.company_id[0] !== pipeline.companyId ||
      !Array.isArray(row.team_id) || row.team_id[0] !== pipeline.teamId ||
      row.x_tngo_enquiry_ref !== reference || row.x_tngo_enquiry_hash !== fingerprint ||
      (previous?.leadId !== undefined && previous.leadId !== row.id)) fail('LEAD_MISMATCH');
  return row.id;
}

/** source.get(id) must read committed, authorized data; never adapt a public request body. */
export function createCrmExporter({ source, store, client, routing } = {}) {
  if (typeof window !== 'undefined') fail('SERVER_ONLY');
  const configured = parseRoutingConfiguration(routing);
  if (!configured) fail('ROUTING_UNAVAILABLE');
  if (typeof source?.get !== 'function' || typeof store?.withLock !== 'function' || typeof client?.verifyRouting !== 'function'
    || typeof client?.findByReference !== 'function' || typeof client?.createLead !== 'function') fail('CONFIGURATION_ERROR');
  async function exportEnquiry(...args) {
    const [id] = args;
    if (args.length !== 1 || !identity(id)) fail('INVALID_ARGUMENT');
    await guarded('ODOO_FAILED', () => client.verifyRouting());
    return guarded('STORE_FAILED', () => store.withLock(async tx => {
      const e = snapshot(await guarded('SOURCE_FAILED', () => source.get(id)), id);
      const pipeline = resolveRoutingRoute(configured, e.routing.routeId);
      if (!pipeline) fail('ROUTING_UNAVAILABLE');
      const reference = `org_tngo:enquiry:${id}`, key = hash(reference), fingerprint = hash(JSON.stringify(e));
      const previous = await guarded('STORE_FAILED', () => tx.read(key));
      validateEntry(previous);
      if (previous && effectiveFingerprint(previous) !== fingerprint) fail('ENQUIRY_CHANGED');
      const entry = previous ?? { fingerprint, status: 'prepared' };
      // A prepared checkpoint is conclusive evidence that this writer has not
      // sent create. Persist it before lookup, then persist creating before send.
      if (!previous) await guarded('STORE_FAILED', () => tx.write(key, entry));
      const rows = await guarded('ODOO_FAILED', () => client.findByReference(reference, pipeline.routeId));
      const found = reconcile(rows, reference, entry.fingerprint, entry, pipeline);
      if (found !== null) {
        await guarded('STORE_FAILED', () => tx.write(key, { ...entry, status: 'complete', leadId: found }));
        return { status: 'reconciled', leadId: found };
      }
      // A timed-out create or a missing completed lead is never permission to recreate.
      if (entry.status !== 'prepared') fail('RECONCILIATION_REQUIRED');
      await guarded('STORE_FAILED', () => tx.write(key, { ...entry, status: 'creating' }));
      const leadId = await guarded('ODOO_FAILED', () => client.createLead(valuesFor(e, reference, entry.fingerprint, pipeline), e.routing.routeId));
      if (!positiveId(leadId)) fail('INVALID_RESPONSE');
      // Verify the actual company, team and markers even after a successful create reply.
      const created = reconcile(await guarded('ODOO_FAILED', () => client.findByReference(reference, pipeline.routeId)), reference, entry.fingerprint, { leadId }, pipeline);
      if (created === null) fail('RECONCILIATION_REQUIRED');
      await guarded('STORE_FAILED', () => tx.write(key, { ...entry, status: 'complete', leadId }));
      return { status: 'created', leadId };
    }));
  }

  async function reconcileEnquiry(...args) {
    const [id, requestId] = args;
    if (args.length !== 2 || !identity(id) || !requestIdentity(requestId)) fail('INVALID_ARGUMENT');
    if (typeof source.getReconciliation !== 'function') fail('CONFIGURATION_ERROR');
    await guarded('ODOO_FAILED', () => client.verifyRouting());
    return guarded('STORE_FAILED', () => store.withLock(async tx => {
      const { routeId, ...request } = reconciliationRequest(await guarded('SOURCE_FAILED', () => source.getReconciliation(id, requestId)), id, requestId, configured);
      const pipeline = resolveRoutingRoute(configured, routeId);
      const reference = `org_tngo:enquiry:${id}`, key = hash(reference);
      const previous = await guarded('STORE_FAILED', () => tx.read(key));
      validateEntry(previous);
      const recorded = previous?.transitions?.find(transition => transition.requestId === requestId);
      if (recorded) {
        if (Object.keys(request).some(field => recorded[field] !== request[field])) fail('ENQUIRY_CHANGED');
        return receiptFor(recorded);
      }
      if (previous && effectiveFingerprint(previous) !== request.previousFingerprint) fail('ENQUIRY_CHANGED');
      const fingerprint = previous?.fingerprint ?? request.previousFingerprint;
      const found = reconcile(await guarded('ODOO_FAILED', () => client.findByReference(reference, routeId)), reference, fingerprint, previous, pipeline);
      let transition, entry;
      if (found !== null) {
        transition = { ...request, outcome: 'existing_lead', leadId: found };
        entry = { fingerprint, status: 'complete', leadId: found, transitions: [...(previous?.transitions ?? []), transition] };
      } else {
        // A missing journal, creating attempt or missing completed lead leaves
        // the outcome uncertain. Only durable prepared evidence permits no-create.
        if (previous?.status !== 'prepared') fail('RECONCILIATION_REQUIRED');
        transition = { ...request, outcome: 'not_created', leadId: null };
        entry = { fingerprint: request.currentFingerprint, status: 'prepared', transitions: [...(previous.transitions ?? []), transition] };
      }
      validateEntry(entry);
      await guarded('STORE_FAILED', () => tx.write(key, entry));
      return receiptFor(transition);
    }));
  }
  return Object.freeze({ exportEnquiry, reconcileEnquiry });
}
