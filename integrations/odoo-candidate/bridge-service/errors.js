const CODES = new Set([
  'ROUTING_UNAVAILABLE', 'RECONCILIATION_CONFLICT', 'RECONCILIATION_UNAVAILABLE', 'CONFIGURATION_ERROR', 'INVALID_ARGUMENT', 'LINUX_REQUIRED', 'UNSAFE_STORAGE', 'TOKEN_UNAVAILABLE',
  'STORE_FAILED', 'WRITER_BUSY', 'INVALID_STORED_STATE', 'SNAPSHOT_UNAVAILABLE', 'INVALID_SNAPSHOT',
  'PAYLOAD_TOO_LARGE', 'NETWORK_ERROR', 'TIMEOUT', 'REDIRECT_BLOCKED', 'RESPONSE_TOO_LARGE',
  'INVALID_RESPONSE', 'HTTP_FAILED', 'UNAUTHORIZED', 'NOT_CONFIGURED', 'STORAGE_UNAVAILABLE',
  'STALE_SEQUENCE', 'SEQUENCE_CONFLICT', 'WRITE_CONFLICT', 'STALE_SNAPSHOT', 'SEQUENCE_EXHAUSTED',
  'BRIDGE_FAILED', 'SOURCE_FAILED', 'ODOO_FAILED', 'RECONCILIATION_REQUIRED', 'ENQUIRY_CHANGED',
  'DUPLICATE_LEAD', 'LEAD_MISMATCH', 'INVALID_ENQUIRY', 'NOT_ROUTED_TO_TNGO', 'CONSENT_REQUIRED',
  'INELIGIBLE_ENQUIRY', 'ACK_FAILED', 'OUTBOX_CONFLICT', 'NOT_FOUND', 'SOURCE_UNAVAILABLE', 'EVENT_UNAVAILABLE',
  'ACK_CONFLICT', 'DELIVERY_UNAVAILABLE', 'INVALID_REQUEST', 'INVALID_JSON',
]);
export class BridgeError extends Error {
  constructor(code) { super(CODES.has(code) ? code : 'BRIDGE_FAILED'); this.name = 'BridgeError'; this.code = this.message; }
}
export function fail(code) { throw new BridgeError(code); }
export function safeFailure(error) {
  let code = 'BRIDGE_FAILED';
  try { const value = Object.getOwnPropertyDescriptor(error, 'code')?.value; if (CODES.has(value)) code = value; } catch {}
  return { ok: false, code };
}
export async function guarded(code, operation) {
  try { return await operation(); } catch (error) {
    if (error instanceof BridgeError) throw error;
    const safe = safeFailure(error); fail(safe.code === 'BRIDGE_FAILED' ? code : safe.code);
  }
}
