import { createHash } from 'node:crypto';
import { fail } from './errors.js';

export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const positiveId = value => Number.isSafeInteger(value) && value > 0;
export const identity = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);
export const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const hash = value => createHash('sha256').update(value).digest('hex');
export const exactKeys = (value, keys) => object(value) && Object.keys(value).sort().join(',') === [...keys].sort().join(',');
const text = (value, maximum) => typeof value === 'string' && value.trim().length > 0 && value.length <= maximum && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
const time = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));

// Keep this ordering identical to the original exporter. Existing journal and
// native marker fingerprints must remain valid, including omission of persisted.
export const SNAPSHOT_FIELDS = Object.freeze(['id', 'organizationId', 'publicReference', 'channelId', 'recipientLabel', 'senderName', 'replyEmail', 'country', 'subject', 'message', 'consentConfirmed', 'createdAt', 'status', 'version']);

export function snapshot(value, id) {
  if (!object(value) || value.persisted !== true || value.id !== id || value.organizationId !== 'org_tngo') fail('INVALID_ENQUIRY');
  if (value.consentConfirmed !== true) fail('CONSENT_REQUIRED');
  if (!object(value.routing) || value.routing.destination !== 'tngo' || !identity(value.routing.routeId) || !time(value.routing.recordedAt)) fail('NOT_ROUTED_TO_TNGO');
  for (const [key, maximum] of Object.entries({ publicReference: 128, channelId: 128, recipientLabel: 256, senderName: 200, replyEmail: 254, subject: 300, message: 12000 })) {
    if (!text(value[key], maximum)) fail('INVALID_ENQUIRY');
  }
  if (value.country !== '' && !text(value.country, 128)) fail('INVALID_ENQUIRY');
  if (!identity(value.channelId) || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value.replyEmail) || !time(value.createdAt) || !positiveId(value.version)) fail('INVALID_ENQUIRY');
  if (!['new', 'reviewed', 'forwarded', 'closed', 'spam'].includes(value.status)) fail('INVALID_ENQUIRY');
  if (['closed', 'spam'].includes(value.status)) fail('INELIGIBLE_ENQUIRY');
  return Object.fromEntries([
    ...SNAPSHOT_FIELDS.map(key => [key, value[key]]),
    ['routing', { destination: 'tngo', routeId: value.routing.routeId, recordedAt: value.routing.recordedAt }],
  ]);
}
