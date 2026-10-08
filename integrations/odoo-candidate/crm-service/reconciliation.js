import { resolveRoutingRoute } from '../routing.js';
import { digest, exactKeys, hash, positiveId, snapshot, SNAPSHOT_FIELDS } from './enquiry-snapshot.js';
import { eventIdentity } from './journal.js';
import { fail } from './errors.js';

function envelope(value, id) {
  if (!exactKeys(value, ['enquiry', 'sourceSha256']) || !digest(value.sourceSha256)
    || !exactKeys(value.enquiry, ['persisted', ...SNAPSHOT_FIELDS, 'routing'])
    || !exactKeys(value.enquiry.routing, ['destination', 'routeId', 'recordedAt'])
    || hash(JSON.stringify(value.enquiry)) !== value.sourceSha256) fail('ENQUIRY_CHANGED');
  const enquiry = snapshot(value.enquiry, id);
  if (Date.parse(enquiry.routing.recordedAt) < Date.parse(enquiry.createdAt)) fail('INVALID_ENQUIRY');
  return { enquiry, fingerprint: hash(JSON.stringify(enquiry)), sourceSha256: value.sourceSha256 };
}

function validEvent(event, id, version) {
  return exactKeys(event, ['id', 'enquiryId', 'version']) && eventIdentity(event.id)
    && event.enquiryId === id && positiveId(event.version) && event.version === version;
}

/** Only the authenticated application source can authorize a version transition. */
export function reconciliationRequest(value, id, requestId, routing) {
  if (!exactKeys(value, ['requestId', 'previousEvent', 'event', 'previous', 'current']) || value.requestId !== requestId) fail('ENQUIRY_CHANGED');
  const previous = envelope(value.previous, id), current = envelope(value.current, id);
  if (!validEvent(value.previousEvent, id, previous.enquiry.version) || !validEvent(value.event, id, current.enquiry.version)
    || value.previousEvent.id === value.event.id || current.enquiry.version <= previous.enquiry.version) fail('ENQUIRY_CHANGED');
  if (!resolveRoutingRoute(routing, previous.enquiry.routing.routeId) || !resolveRoutingRoute(routing, current.enquiry.routing.routeId)) fail('ROUTING_UNAVAILABLE');
  const immutable = SNAPSHOT_FIELDS.filter(key => !['status', 'version'].includes(key));
  if (immutable.some(key => previous.enquiry[key] !== current.enquiry[key])
    || previous.enquiry.routing.routeId !== current.enquiry.routing.routeId
    || Date.parse(current.enquiry.routing.recordedAt) < Date.parse(previous.enquiry.routing.recordedAt)) fail('ENQUIRY_CHANGED');
  return {
    routeId: current.enquiry.routing.routeId,
    requestId, previousEventId: value.previousEvent.id, eventId: value.event.id,
    previousFingerprint: previous.fingerprint, currentFingerprint: current.fingerprint,
    previousSourceSha256: previous.sourceSha256, sourceSha256: current.sourceSha256,
  };
}
