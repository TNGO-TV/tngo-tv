const CODES = new Set([
  'SERVER_ONLY', 'CONFIGURATION_ERROR', 'INVALID_ARGUMENT', 'INVALID_ENQUIRY',
  'NOT_ROUTED_TO_TNGO', 'CONSENT_REQUIRED', 'INELIGIBLE_ENQUIRY', 'ENQUIRY_CHANGED',
  'RECONCILIATION_REQUIRED', 'DUPLICATE_LEAD', 'LEAD_MISMATCH', 'SOURCE_FAILED',
  'STORE_FAILED', 'INVALID_STORED_STATE', 'WRITER_BUSY', 'LINUX_REQUIRED',
  'UNSAFE_STORAGE', 'ODOO_FAILED', 'INVALID_RESPONSE', 'TIMEOUT', 'REDIRECT_BLOCKED',
  'RESPONSE_TOO_LARGE', 'ROUTING_UNAVAILABLE',
]);

export class CrmExportError extends Error {
  constructor(code) {
    super(CODES.has(code) ? code : 'ODOO_FAILED');
    this.name = 'CrmExportError';
    this.code = this.message;
  }
}
export function fail(code) { throw new CrmExportError(code); }
export async function guarded(code, operation) {
  try { return await operation(); } catch (error) {
    if (error instanceof CrmExportError) throw error;
    fail(code);
  }
}
