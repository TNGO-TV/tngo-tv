import { BridgeError, fail, guarded } from './errors.js';
import { createHash } from 'node:crypto';
import { parseRoutingConfiguration, resolveRoutingRoute } from '../routing.js';

export const MAX_CATALOG_BYTES = 4 * 1024 * 1024;
const ORIGINS = new Set(['https://tngo.tv', 'https://tngotv.com']);
const positive = value => Number.isSafeInteger(value) && value > 0;
const cancel = response => { try { Promise.resolve(response?.body?.cancel()).catch(() => {}); } catch {} };
const REMOTE_CODES = new Set(['UNAUTHORIZED', 'NOT_CONFIGURED', 'STORAGE_UNAVAILABLE', 'STALE_SEQUENCE', 'SEQUENCE_CONFLICT', 'WRITE_CONFLICT', 'STALE_SNAPSHOT', 'PAYLOAD_TOO_LARGE', 'INVALID_SNAPSHOT', 'OUTBOX_CONFLICT', 'NOT_FOUND', 'ENQUIRY_CHANGED', 'INELIGIBLE_ENQUIRY', 'SOURCE_UNAVAILABLE', 'EVENT_UNAVAILABLE', 'ACK_CONFLICT', 'DELIVERY_UNAVAILABLE', 'INVALID_REQUEST', 'INVALID_JSON', 'ROUTING_UNAVAILABLE', 'RECONCILIATION_UNAVAILABLE', 'RECONCILIATION_CONFLICT']);
const identity = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key));
export function validateEnquiryEvent(value) {
  if (!exactKeys(value, ['id', 'enquiryId', 'version']) || !identity(value.id) || !identity(value.enquiryId) || !positive(value.version)
      || !value.id.startsWith('outbox_tngo_enquiry_') || !value.enquiryId.startsWith('brand_enquiry_')) fail('INVALID_RESPONSE');
  return { id: value.id, enquiryId: value.enquiryId, version: value.version };
}

export function validateReconciliationRequest(value) {
  if (!exactKeys(value, ['requestId', 'previousEvent', 'event']) || typeof value.requestId !== 'string'
      || !/^reconcile_tngo_enquiry_[a-f0-9]{64}$/.test(value.requestId)) fail('INVALID_RESPONSE');
  const previousEvent = validateEnquiryEvent(value.previousEvent), event = validateEnquiryEvent(value.event);
  if (previousEvent.enquiryId !== event.enquiryId || previousEvent.id === event.id || previousEvent.version >= event.version) fail('INVALID_RESPONSE');
  return { requestId: value.requestId, previousEvent, event };
}

export function validateEnquirySnapshot(value, event, routing) {
  if (!exactKeys(value, ['enquiry', 'sourceSha256']) || typeof value.sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.sourceSha256)
      || value.enquiry?.id !== event.enquiryId || value.enquiry?.version !== event.version
      || value.enquiry?.persisted !== true || value.enquiry?.organizationId !== 'org_tngo'
      || value.enquiry?.routing?.destination !== 'tngo' || value.enquiry?.consentConfirmed !== true
      || createHash('sha256').update(JSON.stringify(value.enquiry)).digest('hex') !== value.sourceSha256) fail('INVALID_RESPONSE');
  if (!resolveRoutingRoute(routing, value.enquiry.routing.routeId)) fail('ROUTING_UNAVAILABLE');
  return value;
}

export function assertBridgeOrigin(origin) { if (!ORIGINS.has(origin)) fail('CONFIGURATION_ERROR'); return origin; }
export function createBridgeClient(config) {
  if (typeof window !== 'undefined' || !config || typeof config !== 'object' || Array.isArray(config)
      || Object.keys(config).some(key => !['origin', 'catalogToken', 'enquiriesToken', 'fetch', 'timeoutMs', 'maxResponseBytes', 'routing'].includes(key))) fail('CONFIGURATION_ERROR');
  const { origin, catalogToken, enquiriesToken, fetch: fetchImpl = globalThis.fetch, timeoutMs = 15000, maxResponseBytes = 65536 } = config;
  assertBridgeOrigin(origin);
  const routing = enquiriesToken !== undefined ? parseRoutingConfiguration(config.routing) : null;
  if (enquiriesToken !== undefined && !routing) fail('ROUTING_UNAVAILABLE');
  if ((!catalogToken && !enquiriesToken) || [catalogToken, enquiriesToken].some(token => token !== undefined && (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)))
      || (catalogToken !== undefined && catalogToken === enquiriesToken) || typeof fetchImpl !== 'function'
      || !positive(timeoutMs) || timeoutMs > 120000 || !positive(maxResponseBytes) || maxResponseBytes > 65536) fail('CONFIGURATION_ERROR');

  async function request(endpoint, token, payload, limit) {
    if (!token) fail('CONFIGURATION_ERROR');
    let body;
    try { body = JSON.stringify(payload); } catch { fail('INVALID_ARGUMENT'); }
    if (Buffer.byteLength(body, 'utf8') > limit) fail('PAYLOAD_TOO_LARGE');
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { reject(new BridgeError('TIMEOUT')); controller.abort(); }, timeoutMs); });
    try {
      return await guarded('NETWORK_ERROR', () => Promise.race([timeout, (async () => {
        const url = `${origin}${endpoint}`;
        const response = await fetchImpl(url, { method: 'POST', redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: controller.signal,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' }, body });
        if (controller.signal.aborted) { cancel(response); fail('TIMEOUT'); }
        if (!response || !Number.isInteger(response.status) || typeof response.headers?.get !== 'function') fail('INVALID_RESPONSE');
        if (response.redirected || (response.status >= 300 && response.status < 400) || (response.url && response.url !== url)) { cancel(response); fail('REDIRECT_BLOCKED'); }
        if (!/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type') ?? '') || typeof response.body?.getReader !== 'function') { cancel(response); fail('INVALID_RESPONSE'); }
        const length = response.headers.get('content-length');
        if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxResponseBytes)) { cancel(response); fail('RESPONSE_TOO_LARGE'); }
        const reader = response.body.getReader(), chunks = [];
        const stop = () => { try { Promise.resolve(reader.cancel()).catch(() => {}); } catch {} };
        controller.signal.addEventListener('abort', stop, { once: true });
        let size = 0;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!(value instanceof Uint8Array)) { stop(); fail('INVALID_RESPONSE'); }
            size += value.byteLength;
            if (size > maxResponseBytes) { stop(); fail('RESPONSE_TOO_LARGE'); }
            chunks.push(value);
          }
        } finally { controller.signal.removeEventListener('abort', stop); reader.releaseLock(); }
        let result;
        try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size))); } catch { fail('INVALID_RESPONSE'); }
        if (response.status !== 200) {
          if (result?.code !== undefined && result?.error !== undefined && result.code !== result.error) fail('HTTP_FAILED');
          const code = result?.code ?? result?.error;
          fail(REMOTE_CODES.has(code) ? code : 'HTTP_FAILED');
        }
        return result;
      })()]));
    } finally { clearTimeout(timer); controller.abort(); }
  }
  async function pushCatalog(envelope) {
    if (!envelope || envelope.schemaVersion !== 1 || !positive(envelope.sequence) || !envelope.state
        || Object.keys(envelope).some(key => !['schemaVersion', 'sequence', 'state'].includes(key))) fail('INVALID_ARGUMENT');
    const result = await request('/api/internal/odoo/catalog', catalogToken, envelope, MAX_CATALOG_BYTES);
    if (!result || result.ok !== true || !['STORED', 'REPLAYED'].includes(result.code) || result.sequence !== envelope.sequence
        || Object.keys(result).some(key => !['ok', 'code', 'sequence'].includes(key))) fail('INVALID_RESPONSE');
    return { ok: true, code: result.code, sequence: result.sequence };
  }
  async function nextEnquiries(...args) {
    if (args.length) fail('INVALID_ARGUMENT');
    const result = await request('/api/internal/odoo/enquiries', enquiriesToken, { operation: 'next' }, 8192);
    if (!exactKeys(result, ['events']) || !Array.isArray(result.events) || result.events.length > 10) fail('INVALID_RESPONSE');
    const events = result.events.map(validateEnquiryEvent);
    if (new Set(events.map(event => event.id)).size !== events.length || new Set(events.map(event => event.enquiryId)).size !== events.length) fail('INVALID_RESPONSE');
    return events;
  }
  async function readEnquiry(value) {
    const event = validateEnquiryEvent(value);
    const result = await request('/api/internal/odoo/enquiries', enquiriesToken, { operation: 'read', eventId: event.id, expectedVersion: event.version }, 8192);
    if (!exactKeys(result, ['event', 'enquiry', 'sourceSha256']) || !/^[a-f0-9]{64}$/.test(result.sourceSha256)) fail('INVALID_RESPONSE');
    const actual = validateEnquiryEvent(result.event);
    if (actual.id !== event.id || actual.enquiryId !== event.enquiryId || actual.version !== event.version) fail('INVALID_RESPONSE');
    validateEnquirySnapshot({ enquiry: result.enquiry, sourceSha256: result.sourceSha256 }, event, routing);
    return { event: actual, enquiry: result.enquiry, sourceSha256: result.sourceSha256 };
  }
  async function ackEnquiry(value, receipt) {
    const event = validateEnquiryEvent(value);
    if (!exactKeys(receipt, ['sourceSha256', 'leadId']) || typeof receipt.sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.sourceSha256) || !positive(receipt.leadId)) fail('INVALID_ARGUMENT');
    const result = await request('/api/internal/odoo/enquiries', enquiriesToken, { operation: 'ack', eventId: event.id, expectedVersion: event.version, ...receipt }, 8192);
    if (!exactKeys(result, ['acknowledged', 'replayed']) || result.acknowledged !== true || typeof result.replayed !== 'boolean') fail('INVALID_RESPONSE');
    return { acknowledged: true, replayed: result.replayed };
  }
  async function nextReconciliations(...args) {
    if (args.length) fail('INVALID_ARGUMENT');
    const result = await request('/api/internal/odoo/enquiries', enquiriesToken, { operation: 'next-reconciliations' }, 8192);
    if (!exactKeys(result, ['requests']) || !Array.isArray(result.requests) || result.requests.length > 10) fail('INVALID_RESPONSE');
    const requests = result.requests.map(validateReconciliationRequest);
    if (new Set(requests.map(value => value.requestId)).size !== requests.length
        || new Set(requests.map(value => value.event.enquiryId)).size !== requests.length) fail('INVALID_RESPONSE');
    return requests;
  }
  async function readReconciliation(value) {
    const pending = validateReconciliationRequest(value);
    const result = await request('/api/internal/odoo/enquiries', enquiriesToken,
      { operation: 'read-reconciliation', requestId: pending.requestId, expectedVersion: pending.event.version }, 8192);
    if (!exactKeys(result, ['requestId', 'previousEvent', 'event', 'previous', 'current'])) fail('INVALID_RESPONSE');
    const actual = validateReconciliationRequest({ requestId: result.requestId, previousEvent: result.previousEvent, event: result.event });
    if (JSON.stringify(actual) !== JSON.stringify(pending)) fail('INVALID_RESPONSE');
    validateEnquirySnapshot(result.previous, actual.previousEvent, routing);
    validateEnquirySnapshot(result.current, actual.event, routing);
    return { ...actual, previous: result.previous, current: result.current };
  }
  async function ackReconciliation(value, receipt) {
    const pending = validateReconciliationRequest(value);
    if (!exactKeys(receipt, ['sourceSha256', 'previousSourceSha256', 'previousFingerprint', 'currentFingerprint', 'outcome', 'leadId'])
        || !['sourceSha256', 'previousSourceSha256', 'previousFingerprint', 'currentFingerprint'].every(key => typeof receipt[key] === 'string' && /^[a-f0-9]{64}$/.test(receipt[key]))
        || !['existing_lead', 'not_created'].includes(receipt.outcome)
        || (receipt.outcome === 'existing_lead' ? !positive(receipt.leadId) : receipt.leadId !== null)) fail('INVALID_ARGUMENT');
    const result = await request('/api/internal/odoo/enquiries', enquiriesToken,
      { operation: 'ack-reconciliation', requestId: pending.requestId, expectedVersion: pending.event.version, ...receipt }, 8192);
    if (!exactKeys(result, ['acknowledged', 'replayed', 'outcome']) || result.acknowledged !== true || typeof result.replayed !== 'boolean' || result.outcome !== receipt.outcome) fail('INVALID_RESPONSE');
    return { acknowledged: true, replayed: result.replayed, outcome: result.outcome };
  }
  return Object.freeze({ pushCatalog, nextEnquiries, readEnquiry, ackEnquiry, nextReconciliations, readReconciliation, ackReconciliation });
}
