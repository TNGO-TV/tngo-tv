const CODES = new Set([
  'LINUX_REQUIRED', 'INVALID_ARGUMENT', 'UNSAFE_STORAGE', 'STORE_FAILED', 'WRITER_BUSY',
  'INVALID_STORED_STATE', 'SNAPSHOT_REQUIRED', 'SNAPSHOT_TOO_LARGE', 'INVALID_RESPONSE',
  'MAPPING_COLLISION', 'STALE_MAPPING', 'MAPPING_NOT_FOUND', 'PAGINATION_LIMIT',
  'CONFIGURATION_ERROR', 'AUTHENTICATION_FAILED', 'ACCESS_DENIED', 'ENDPOINT_UNAVAILABLE',
  'CATALOG_UNAVAILABLE', 'RATE_LIMITED', 'ODOO_REQUEST_FAILED', 'NETWORK_ERROR', 'TIMEOUT',
  'REDIRECT_BLOCKED', 'RESPONSE_TOO_LARGE', 'SERVER_ONLY', 'CATALOG_OPERATION_FAILED',
]);

export class CatalogServiceError extends Error {
  constructor(code) {
    super(CODES.has(code) ? code : 'CATALOG_OPERATION_FAILED');
    this.name = 'CatalogServiceError';
    this.code = this.message;
  }
}

export function fail(code) { throw new CatalogServiceError(code); }

export function safeFailure(error) {
  const result = { ok: false, code: 'CATALOG_OPERATION_FAILED' };
  try {
    const code = Object.getOwnPropertyDescriptor(error, 'code')?.value;
    const status = Object.getOwnPropertyDescriptor(error, 'status')?.value;
    if (CODES.has(code)) result.code = code;
    if (Number.isInteger(status) && status >= 100 && status <= 599) result.status = status;
  } catch { /* Never serialize exceptions or their getters. */ }
  return result;
}
