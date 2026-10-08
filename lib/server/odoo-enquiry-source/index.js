// Server-only committed source. No database writes, network access or credentials.
import { createHash } from 'node:crypto';
import { fail, guarded } from '../crm-service/errors.js';

const ORG = 'org_tngo';
const ROUTING_ACTION = 'brand_enquiry.tngo_route_confirmed';
const identity = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const positive = value => Number.isSafeInteger(value) && value > 0;
const hash = value => createHash('sha256').update(value).digest('hex');
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const plain = (value, max, optional = false) => typeof value === 'string' && value.length <= max &&
  (optional || value.length > 0) && value === value.trim() && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value);
function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
  const millis = Date.parse(value);
  return Number.isFinite(millis) && new Date(millis).toISOString() === (value.length === 20 ? value.slice(0, -1) + '.000Z' : value);
}

// One joined statement keeps content, exact-version routing and audit evidence in
// the same read snapshot. Absent evidence is deliberately not an eligible row.
const QUERY = `
SELECT e.id, e.organization_id AS organizationId, e.public_reference AS publicReference,
       e.channel_id AS channelId, e.recipient_label AS recipientLabel,
       e.sender_name AS senderName, e.reply_email AS replyEmail, e.country,
       e.subject, e.message, e.message_sha256 AS messageSha256,
       e.create_request_sha256 AS createRequestSha256,
       e.consent_confirmed AS consentConfirmed, e.created_at AS createdAt, e.status, e.version,
       r.organization_id AS routingOrganizationId, r.enquiry_id AS routingEnquiryId,
       r.enquiry_version AS routingVersion, r.schema_version AS routingSchemaVersion,
       r.destination AS routingDestination, r.route_id AS routingRouteId,
       r.consent_confirmed AS routingConsentConfirmed, r.recorded_at AS routingRecordedAt,
       r.source_request_sha256 AS routingRequestSha256, r.audit_event_id AS routingAuditId,
       a.id AS auditId, a.organization_id AS auditOrganizationId,
       a.action AS auditAction, a.entity_type AS auditEntityType, a.entity_id AS auditEntityId,
       a.payload_json AS auditPayloadJson, a.created_at AS auditCreatedAt
FROM brand_enquiries e
LEFT JOIN tngo_enquiry_routing r
  ON r.organization_id = e.organization_id AND r.enquiry_id = e.id AND r.enquiry_version = e.version
LEFT JOIN audit_events a ON a.id = r.audit_event_id AND a.organization_id = e.organization_id
WHERE e.organization_id = ? AND e.id = ?
LIMIT 2`;

function envelope(row, id, allowedRoutes) {
  if (!object(row) || row.id !== id || row.organizationId !== ORG || !positive(row.version)) fail('INVALID_ENQUIRY');
  if (row.consentConfirmed !== 1) fail('CONSENT_REQUIRED');
  if (!['new', 'reviewed', 'forwarded', 'closed', 'spam'].includes(row.status)) fail('INVALID_ENQUIRY');
  if (['closed', 'spam'].includes(row.status)) fail('INELIGIBLE_ENQUIRY');
  if (row.routingDestination !== 'tngo' || !allowedRoutes.has(row.routingRouteId)) fail('NOT_ROUTED_TO_TNGO');
  if (row.routingOrganizationId !== ORG || row.routingEnquiryId !== id ||
      row.routingVersion !== row.version || row.routingSchemaVersion !== 1) fail('NOT_ROUTED_TO_TNGO');
  if (row.routingConsentConfirmed !== 1) fail('CONSENT_REQUIRED');
  for (const [key, maximum] of Object.entries({ publicReference: 128, recipientLabel: 256, senderName: 120, replyEmail: 254, subject: 160, message: 2000 })) {
    if (!plain(row[key], maximum)) fail('INVALID_ENQUIRY');
  }
  if (!identity(row.channelId) || !plain(row.country, 100, true) || row.message.length < 10 ||
      !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(row.replyEmail) || row.replyEmail !== row.replyEmail.toLowerCase() ||
      !timestamp(row.createdAt) || !timestamp(row.routingRecordedAt) ||
      Date.parse(row.routingRecordedAt) < Date.parse(row.createdAt)) fail('INVALID_ENQUIRY');
  if (!identity(row.routingAuditId) || row.auditId !== row.routingAuditId || row.auditOrganizationId !== ORG ||
      row.auditAction !== ROUTING_ACTION || row.auditEntityType !== 'brand_enquiry' || row.auditEntityId !== id ||
      row.auditCreatedAt !== row.routingRecordedAt || typeof row.auditPayloadJson !== 'string' ||
      Buffer.byteLength(row.auditPayloadJson, 'utf8') > 4096) fail('NOT_ROUTED_TO_TNGO');
  let proof;
  try { proof = JSON.parse(row.auditPayloadJson); } catch { fail('NOT_ROUTED_TO_TNGO'); }
  if (!object(proof) || proof.schemaVersion !== 1 || proof.destination !== 'tngo' ||
      proof.enquiryId !== id || proof.enquiryVersion !== row.version || proof.routeId !== row.routingRouteId ||
      proof.consentConfirmed !== true || proof.recordedAt !== row.routingRecordedAt ||
      proof.channelId !== row.channelId || proof.publicReference !== row.publicReference ||
      proof.sourceRequestSha256 !== row.routingRequestSha256) fail('NOT_ROUTED_TO_TNGO');
  const canonicalRequest = JSON.stringify({
    channelId: row.channelId, routeId: row.routingRouteId, name: row.senderName,
    replyEmail: row.replyEmail, country: row.country, subject: row.subject,
    message: row.message, consentConfirmed: true,
  });
  if (!digest(row.messageSha256) || !digest(row.createRequestSha256) || !digest(row.routingRequestSha256) ||
      row.messageSha256 !== hash(row.message) || row.createRequestSha256 !== hash(canonicalRequest) ||
      row.routingRequestSha256 !== row.createRequestSha256) fail('ENQUIRY_CHANGED');
  return {
    persisted: true, id: row.id, organizationId: ORG, publicReference: row.publicReference,
    channelId: row.channelId, recipientLabel: row.recipientLabel, senderName: row.senderName,
    replyEmail: row.replyEmail, country: row.country, subject: row.subject, message: row.message,
    consentConfirmed: true, createdAt: row.createdAt, status: row.status, version: row.version,
    routing: { destination: 'tngo', routeId: row.routingRouteId, recordedAt: row.routingRecordedAt },
  };
}

/** Inject a trusted primary/causally consistent database read binding, never a request body. */
export function createCommittedEnquirySource(options) {
  if (typeof window !== 'undefined') fail('SERVER_ONLY');
  if (!object(options) || Object.keys(options).some(key => !['db', 'allowedRouteIds'].includes(key)) ||
      typeof options.db?.prepare !== 'function' || !Array.isArray(options.allowedRouteIds) ||
      options.allowedRouteIds.length < 1 || options.allowedRouteIds.length > 100 ||
      options.allowedRouteIds.some(id => !identity(id)) ||
      new Set(options.allowedRouteIds).size !== options.allowedRouteIds.length) fail('CONFIGURATION_ERROR');
  const db = options.db;
  // Copy trusted configuration so later caller mutation cannot broaden routing.
  const allowedRoutes = new Set(options.allowedRouteIds);
  return Object.freeze({
    async get(...args) {
      if (args.length !== 1 || !identity(args[0])) fail('INVALID_ARGUMENT');
      const id = args[0];
      return guarded('SOURCE_FAILED', async () => {
        const result = await db.prepare(QUERY).bind(ORG, id).all();
        if (!object(result) || result.success !== true || !Array.isArray(result.results)) fail('SOURCE_FAILED');
        if (result.results.length > 1) fail('INVALID_ENQUIRY');
        if (result.results.length === 0) return null;
        return envelope(result.results[0], id, allowedRoutes);
      });
    },
    /** Explicit reconciliation only; ordinary get() retains its exact-current-version gate. */
    async getHistorical(...args) {
      if (args.length !== 2 || !identity(args[0]) || !positive(args[1])) fail('INVALID_ARGUMENT');
      const [id, version] = args;
      return guarded('SOURCE_FAILED', async () => {
        const result = await db.prepare(QUERY.replace('r.enquiry_version = e.version', 'r.enquiry_version = ?')).bind(version, ORG, id).all();
        if (!object(result) || result.success !== true || !Array.isArray(result.results) || result.results.length !== 1) fail('SOURCE_FAILED');
        const row = result.results[0];
        try {
          // Historical recovery is stricter than an ordinary source read: keep
          // compact append-only evidence unambiguous, including duplicate keys.
          if (JSON.stringify(JSON.parse(row.auditPayloadJson)) !== row.auditPayloadJson) fail('NOT_ROUTED_TO_TNGO');
        } catch { fail('NOT_ROUTED_TO_TNGO'); }
        if (row.consentConfirmed !== 1 || !['new', 'reviewed', 'forwarded'].includes(row.status)
            || !positive(row.version) || version >= row.version || row.version > 501) fail('INELIGIBLE_ENQUIRY');
        const history = await db.prepare(`SELECT payload_json AS payloadJson FROM audit_events
          WHERE organization_id=? AND entity_type='brand_enquiry' AND entity_id=? AND action='brand_enquiry.status_changed'
          LIMIT 501`).bind(ORG, id).all();
        if (history.success !== true || !Array.isArray(history.results) || history.results.length !== row.version - 1) fail('ENQUIRY_CHANGED');
        const transitions = history.results.map(item => {
          if (typeof item.payloadJson !== 'string' || item.payloadJson.length > 2048) fail('ENQUIRY_CHANGED');
          let transition; try { transition = JSON.parse(item.payloadJson); } catch { fail('ENQUIRY_CHANGED'); }
          if (JSON.stringify(transition) !== item.payloadJson) fail('ENQUIRY_CHANGED');
          if (!object(transition) || Object.keys(transition).sort().join(',') !== 'fromStatus,fromVersion,toStatus,toVersion'
              || !positive(transition.fromVersion) || transition.toVersion !== transition.fromVersion + 1
              || !['new', 'reviewed', 'forwarded'].includes(transition.fromStatus)
              || !['reviewed', 'forwarded'].includes(transition.toStatus)) fail('ENQUIRY_CHANGED');
          return transition;
        }).sort((a, b) => a.fromVersion - b.fromVersion);
        let status = 'new', historicalStatus = version === 1 ? 'new' : null;
        for (let index = 0; index < transitions.length; index++) {
          const step = transitions[index];
          if (step.fromVersion !== index + 1 || step.fromStatus !== status) fail('ENQUIRY_CHANGED');
          status = step.toStatus;
          if (step.toVersion === version) historicalStatus = status;
        }
        if (status !== row.status || historicalStatus === null) fail('ENQUIRY_CHANGED');
        // The original proof, content hashes and exact historical version are all
        // checked by the same validator as current reads. No proof is invented.
        return envelope({ ...row, version, status: historicalStatus }, id, allowedRoutes);
      });
    },
  });
}
