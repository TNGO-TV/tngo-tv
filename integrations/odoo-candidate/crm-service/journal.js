import { digest, exactKeys, identity, object, positiveId } from './enquiry-snapshot.js';
import { fail } from './errors.js';

export const RECEIPT_FIELDS = Object.freeze(['outcome', 'leadId', 'previousFingerprint', 'currentFingerprint', 'previousSourceSha256', 'sourceSha256', 'requestId']);
const TRANSITION_FIELDS = [...RECEIPT_FIELDS, 'previousEventId', 'eventId'];
export const requestIdentity = value => identity(value) && value.startsWith('reconcile_tngo_enquiry_');
export const eventIdentity = value => identity(value) && value.startsWith('outbox_tngo_enquiry_');

function validTransition(value) {
  return exactKeys(value, TRANSITION_FIELDS) && requestIdentity(value.requestId)
    && eventIdentity(value.previousEventId) && eventIdentity(value.eventId) && value.previousEventId !== value.eventId
    && ['previousFingerprint', 'currentFingerprint', 'previousSourceSha256', 'sourceSha256'].every(key => digest(value[key]))
    && value.previousFingerprint !== value.currentFingerprint && value.previousSourceSha256 !== value.sourceSha256
    && (value.outcome === 'existing_lead' ? positiveId(value.leadId) : value.outcome === 'not_created' && value.leadId === null);
}

/** Accept legacy entries without rewriting or clearing their creation evidence. */
export function validEntry(entry) {
  if (!object(entry) || Object.keys(entry).some(key => !['fingerprint', 'status', 'leadId', 'transitions'].includes(key))
    || !digest(entry.fingerprint) || !['prepared', 'creating', 'complete'].includes(entry.status)
    || (entry.status === 'complete' ? !positiveId(entry.leadId) : entry.leadId !== undefined)) return false;
  if (!Object.hasOwn(entry, 'transitions')) return true;
  if (!Array.isArray(entry.transitions) || !entry.transitions.length) return false;
  const requests = new Set();
  let markerFingerprint = null, effectiveFingerprint = null, sourceSha256 = null, leadId = null;
  for (const transition of entry.transitions) {
    if (!validTransition(transition) || requests.has(transition.requestId)) return false;
    requests.add(transition.requestId);
    if (markerFingerprint === null) markerFingerprint = transition.previousFingerprint;
    if (effectiveFingerprint !== null && (transition.previousFingerprint !== effectiveFingerprint || transition.previousSourceSha256 !== sourceSha256)) return false;
    if (transition.outcome === 'not_created') {
      if (leadId !== null) return false;
      markerFingerprint = transition.currentFingerprint;
    } else {
      if (leadId !== null && leadId !== transition.leadId) return false;
      leadId = transition.leadId;
    }
    effectiveFingerprint = transition.currentFingerprint;
    sourceSha256 = transition.sourceSha256;
  }
  return entry.fingerprint === markerFingerprint && (leadId === null || (entry.status === 'complete' && entry.leadId === leadId));
}

export function validateEntry(entry) {
  if (entry !== null && !validEntry(entry)) fail('INVALID_STORED_STATE');
}

export function effectiveFingerprint(entry) {
  return entry.transitions?.at(-1)?.currentFingerprint ?? entry.fingerprint;
}

export function receiptFor(transition) {
  return Object.fromEntries(RECEIPT_FIELDS.map(key => [key, transition[key]]));
}

/** Guard accidental history loss/downgrade as well as malformed entry shapes. */
export function validEntryUpdate(previous, next) {
  if (!validEntry(next)) return false;
  if (previous === null) return !next.transitions?.some(transition => transition.outcome === 'not_created');
  if (!validEntry(previous)) return false;
  const before = previous.transitions ?? [], after = next.transitions ?? [];
  if (after.length < before.length || after.length > before.length + 1
    || before.some((transition, index) => TRANSITION_FIELDS.some(key => transition[key] !== after[index][key]))) return false;
  if (previous.status === 'complete' && (next.status !== 'complete' || previous.leadId !== next.leadId)) return false;
  if (previous.status === 'creating' && next.status === 'prepared') return false;
  const appended = after.length > before.length ? after.at(-1) : null;
  if (appended && appended.previousFingerprint !== effectiveFingerprint(previous)) return false;
  if (appended?.outcome === 'not_created') {
    return previous.status === 'prepared' && next.status === 'prepared' && next.fingerprint === appended.currentFingerprint;
  }
  return previous.fingerprint === next.fingerprint;
}
