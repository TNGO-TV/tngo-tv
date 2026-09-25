export const ODOO_CATALOG_MAX_BYTES = 4 * 1024 * 1024;
export const ODOO_CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ROWS = 10000;
const FAILURE_CODES = new Set([
  'LINUX_REQUIRED', 'INVALID_ARGUMENT', 'UNSAFE_STORAGE', 'STORE_FAILED', 'WRITER_BUSY',
  'INVALID_STORED_STATE', 'SNAPSHOT_REQUIRED', 'SNAPSHOT_TOO_LARGE', 'INVALID_RESPONSE',
  'MAPPING_COLLISION', 'STALE_MAPPING', 'MAPPING_NOT_FOUND', 'PAGINATION_LIMIT',
  'CONFIGURATION_ERROR', 'AUTHENTICATION_FAILED', 'ACCESS_DENIED', 'ENDPOINT_UNAVAILABLE',
  'CATALOG_UNAVAILABLE', 'RATE_LIMITED', 'ODOO_REQUEST_FAILED', 'NETWORK_ERROR', 'TIMEOUT',
  'REDIRECT_BLOCKED', 'RESPONSE_TOO_LARGE', 'SERVER_ONLY', 'CATALOG_OPERATION_FAILED',
]);

export class OdooCatalogError extends Error {
  constructor(code) { super(code); this.name = 'OdooCatalogError'; this.code = code; }
}
const fail = () => { throw new OdooCatalogError('INVALID_SNAPSHOT'); };
const positive = value => Number.isSafeInteger(value) && value > 0;
function object(value, required, optional = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      required.some(key => !Object.hasOwn(value, key)) ||
      Reflect.ownKeys(value).some(key => !required.includes(key) && !optional.includes(key))) fail();
}
function text(value, max = 4096) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) fail();
  return value;
}
function identity(value) { const id = text(value, 256); if (id !== id.trim()) fail(); return id; }
function iso(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) fail();
  return value;
}

/** Strict metadata-only contract. Unknown fields are rejected, never persisted. */
export function validateOdooCatalogState(value) {
  object(value, ['schemaVersion', 'companyId', 'websiteId', 'catalog', 'mappings', 'lastSync']);
  if (value.schemaVersion !== 1 || value.companyId !== 1 || value.websiteId !== 1 ||
      !Array.isArray(value.mappings) || value.mappings.length > MAX_ROWS) fail();
  let catalog = null;
  if (value.catalog !== null) {
    const raw = value.catalog;
    object(raw, ['source', 'updatedAt', 'company', 'courses']);
    object(raw.company, ['id', 'name']);
    if (raw.source !== 'odoo_native' || raw.company.id !== 1 || !Array.isArray(raw.courses) || raw.courses.length > MAX_ROWS) fail();
    let previous = 0;
    const courses = raw.courses.map(row => {
      object(row, ['odoo_course_id', 'title', 'course_type', 'visibility', 'enrollment_policy']);
      if (!positive(row.odoo_course_id) || row.odoo_course_id <= previous ||
          !['training', 'documentation'].includes(row.course_type) ||
          !['public', 'connected', 'members', 'link'].includes(row.visibility) ||
          !['public', 'invite'].includes(row.enrollment_policy)) fail();
      previous = row.odoo_course_id;
      return { odoo_course_id: row.odoo_course_id, title: text(row.title), course_type: row.course_type,
        visibility: row.visibility, enrollment_policy: row.enrollment_policy };
    });
    catalog = { source: 'odoo_native', updatedAt: iso(raw.updatedAt), company: { id: 1, name: text(raw.company.name) }, courses };
  }
  const programmes = new Set(), odooIds = new Set();
  const mappings = value.mappings.map(row => {
    object(row, ['programmeId', 'odooCourseId', 'companyId', 'websiteId']);
    if (row.companyId !== 1 || row.websiteId !== 1 || !positive(row.odooCourseId)) fail();
    const programmeId = identity(row.programmeId);
    if (programmes.has(programmeId) || odooIds.has(row.odooCourseId)) fail();
    programmes.add(programmeId); odooIds.add(row.odooCourseId);
    return { programmeId, odooCourseId: row.odooCourseId, companyId: 1, websiteId: 1 };
  }).sort((a, b) => a.programmeId < b.programmeId ? -1 : a.programmeId > b.programmeId ? 1 : 0);
  let lastSync = null;
  if (value.lastSync !== null) {
    const raw = value.lastSync;
    if (raw?.ok === true) {
      object(raw, ['at', 'ok', 'code', 'courseCount']);
      if (!catalog || raw.code !== 'SYNCED' || raw.courseCount !== catalog.courses.length || raw.at !== catalog.updatedAt) fail();
      lastSync = { at: iso(raw.at), ok: true, code: 'SYNCED', courseCount: raw.courseCount };
    } else {
      object(raw, ['at', 'ok', 'code'], ['status']);
      if (raw.ok !== false || !FAILURE_CODES.has(raw.code) ||
          (raw.status !== undefined && (!Number.isInteger(raw.status) || raw.status < 100 || raw.status > 599))) fail();
      const at = iso(raw.at);
      if (catalog && at < catalog.updatedAt) fail();
      lastSync = { at, ok: false, code: raw.code, ...(raw.status === undefined ? {} : { status: raw.status }) };
    }
  } else if (catalog) fail();
  return { schemaVersion: 1, companyId: 1, websiteId: 1, catalog, mappings, lastSync };
}

export function validateOdooCatalogEnvelope(value) {
  object(value, ['schemaVersion', 'sequence', 'state']);
  if (value.schemaVersion !== 1 || !positive(value.sequence)) fail();
  return { schemaVersion: 1, sequence: value.sequence, state: validateOdooCatalogState(value.state) };
}
